import "server-only";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { logActivity } from "./activity";
import { db, rowsOf } from "./db";
import { readObject } from "./storage";

/**
 * AI resume screening. When an application arrives (and on "Re-screen"), the candidate's resume is read against the job and Google Gemini
 * returns a score (0-100), a short summary, the top strengths and gaps, and a recommendation (shortlist / review / reject), saved on the
 * candidate.
 *
 *   GEMINI_API_KEY   the API key (server only; sent in the x-goog-api-key header, never in the address). Without it nothing is sent and the
 *                    candidate shows "AI screening is not set up".
 *   REC_AI_MODEL     optional; default gemini-1.5-flash. Google retires older models: if screening fails with "model not found", set a
 *                    current one here (for example gemini-2.5-flash), no code change needed.
 *
 * How the resume is read: a PDF goes to Gemini as the document itself (inline data); a .docx is turned into text first (mammoth); an old
 * binary .doc cannot be read, so the screening uses the application's answers only and says so. The answer is asked for as JSON and
 * checked against the expected shape before it is saved. The score is advice for the recruiter, never a decision: nothing changes the
 * candidate's status by itself.
 */

const MODEL = () => (process.env.REC_AI_MODEL ?? "").trim() || "gemini-1.5-flash";
const API_KEY = () => (process.env.GEMINI_API_KEY ?? "").trim();
export const aiConfigured = () => !!API_KEY();

const SYSTEM =
  "You are an expert HR recruiter at MCCIA, the Mahratta Chamber of Commerce Industries and Agriculture in Pune, India. " +
  "Evaluate this candidate's resume against the job requirements and return ONLY valid JSON, no other text. " +
  "Judge only job-relevant qualifications and experience; ignore name, gender, age, religion, caste, photo and anything else unrelated to the work.";

const Screening = z.object({
  score: z.coerce.number().int().min(0).max(100),
  summary: z.string(),
  strengths: z.array(z.string()),
  gaps: z.array(z.string()),
  recommendation: z.enum(["shortlist", "review", "reject"]),
});
export type ScreeningResult = z.infer<typeof Screening>;

/** A part of a Gemini request: text, or a file's bytes inline (base64). */
type Part = { text: string } | { inline_data: { mime_type: string; data: string } };

/** A failed Gemini call, with the HTTP status (0 when it never got an answer). */
class GeminiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** One generateContent call; returns the model's text. Throws GeminiError. */
async function generate(parts: Part[]): Promise<string> {
  let res: Response;
  try {
    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(MODEL())}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": API_KEY() },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM }] },
        contents: [{ role: "user", parts }],
        generationConfig: { responseMimeType: "application/json", temperature: 0.2, maxOutputTokens: 2048 },
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(90_000),
    });
  } catch {
    throw new GeminiError(0, "network");
  }
  const body = (await res.json().catch(() => null)) as {
    candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
    promptFeedback?: { blockReason?: string };
    error?: { message?: string; status?: string };
  } | null;
  if (!res.ok) throw new GeminiError(res.status, body?.error?.message ?? `HTTP ${res.status}`);
  if (body?.promptFeedback?.blockReason) throw new GeminiError(200, `blocked:${body.promptFeedback.blockReason}`);
  const c = body?.candidates?.[0];
  if (c?.finishReason === "SAFETY" || c?.finishReason === "RECITATION" || c?.finishReason === "PROHIBITED_CONTENT") throw new GeminiError(200, `blocked:${c.finishReason}`);
  const text = (c?.content?.parts ?? []).map((p) => p.text ?? "").join("").trim();
  if (!text) throw new GeminiError(200, "empty");
  return text;
}

/** The JSON object in the model's text (tolerates a ```json fence around it). Null when it is not valid JSON. */
function parseJson(text: string): unknown {
  const t = text.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
  try {
    return JSON.parse(t);
  } catch {
    const m = /\{[\s\S]*\}/.exec(t);
    if (!m) return null;
    try {
      return JSON.parse(m[0]);
    } catch {
      return null;
    }
  }
}

type Row = {
  id: string; name: string; resume_url: string | null; resume_mime: string | null; resume_name: string | null;
  experience_years: number | null; current_company: string | null; responses: Record<string, { label: string; value: string }> | null;
  job_title: string; job_description: string; job_requirements: string; department: string; job_id: string; department_id: string;
};

const stripHtml = (html: string) => html.replace(/<\/(p|li|h\d|tr|div)>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();

/** The resume as Gemini parts: the PDF itself, the text of a .docx, or nothing (with the reason). */
async function resumeContent(r: Row): Promise<{ blocks: Part[]; text: string | null; note: string | null }> {
  if (!r.resume_url) return { blocks: [], text: null, note: "No resume was uploaded." };
  const bytes = await readObject(r.resume_url);
  if (!bytes) return { blocks: [], text: null, note: "The resume file is missing from storage." };
  const ext = (r.resume_name ?? r.resume_url).split(".").pop()?.toLowerCase();
  if (ext === "pdf" || r.resume_mime === "application/pdf") {
    return { blocks: [{ inline_data: { mime_type: "application/pdf", data: Buffer.from(bytes).toString("base64") } }], text: null, note: null };
  }
  if (ext === "docx") {
    const mammoth = await import("mammoth");
    const { value } = await mammoth.convertToHtml({ arrayBuffer: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer });
    const text = stripHtml(value);
    return text ? { blocks: [], text, note: null } : { blocks: [], text: null, note: "The .docx resume has no readable text." };
  }
  return { blocks: [], text: null, note: "The resume is an old .doc file, which cannot be read automatically; only the application's answers were used." };
}

/**
 * Screens one candidate and saves the result. Never throws: a failure is saved as ai_error (shown on the candidate) and logged, and the
 * application itself is never affected.
 */
export async function screenCandidate(candidateId: string, actor?: { id: string; name: string } | null): Promise<{ ok: boolean; error?: string }> {
  const fail = async (error: string) => {
    await db.execute(sql`update rec_candidates set ai_error = ${error}, updated_at = now() where id = ${candidateId}`).catch(() => undefined);
    return { ok: false, error };
  };
  if (!aiConfigured()) return fail("AI screening is not set up (GEMINI_API_KEY).");
  try {
    const [r] = rowsOf<Row>(await db.execute(sql`
      select c.id, c.name, c.resume_url, c.resume_mime, c.resume_name, c.experience_years, c.current_company, c.responses, c.job_id, c.department_id,
        j.title as job_title, j.description as job_description, j.requirements as job_requirements, d.name as department
      from rec_candidates c join rec_jobs j on j.id = c.job_id join rec_departments d on d.id = c.department_id where c.id = ${candidateId}`));
    if (!r) return { ok: false, error: "Candidate not found." };
    const resume = await resumeContent(r);
    const answers = Object.values(r.responses ?? {}).filter((a) => a.value).map((a) => `${a.label}: ${a.value}`).join("\n");
    const facts = [
      r.experience_years != null ? `Years of experience (stated): ${r.experience_years}` : null,
      r.current_company ? `Current company (stated): ${r.current_company}` : null,
      answers ? `Application answers:\n${answers}` : null,
      resume.note ? `Note: ${resume.note}` : null,
    ].filter(Boolean).join("\n");
    const prompt =
      `Job Title: ${r.job_title}\nDepartment: ${r.department}\nJob Description: ${r.job_description || "(none given)"}\nRequirements: ${r.job_requirements || "(none given)"}\n\n` +
      `Candidate Resume:\n${resume.blocks.length ? "(the attached PDF)" : (resume.text ?? "(not available)")}\n\n${facts}\n\n` +
      "Return JSON: { score: number (0-100), summary: string (2-3 sentences), strengths: string[] (top 3), gaps: string[] (top 3 gaps or concerns), recommendation: 'shortlist'|'review'|'reject' }";

    const raw = parseJson(await generate([...resume.blocks, { text: prompt }]));
    const parsed = Screening.safeParse(raw);
    if (!parsed.success) return fail("The AI's answer could not be read. Try Re-screen.");
    const out = parsed.data;
    const result: ScreeningResult = { ...out, strengths: out.strengths.slice(0, 3), gaps: out.gaps.slice(0, 3) };
    await db.execute(sql`update rec_candidates set ai_score = ${result.score}, ai_summary = ${result.summary}, ai_strengths = ${JSON.stringify(result.strengths)}::jsonb,
      ai_gaps = ${JSON.stringify(result.gaps)}::jsonb, ai_recommendation = ${result.recommendation}, ai_screened_at = now(), ai_error = null, updated_at = now()
      where id = ${candidateId}`);
    await logActivity({ candidateId, jobId: r.job_id, departmentId: r.department_id, actor: actor ?? null, kind: "ai_screened", message: `AI screening: score ${result.score}, recommends ${result.recommendation}` });
    return { ok: true };
  } catch (e) {
    let msg = "AI screening failed. Try Re-screen later.";
    if (e instanceof GeminiError) {
      if (e.message.startsWith("blocked:")) msg = "The AI declined to screen this resume.";
      else if (e.message === "empty") msg = "The AI returned no answer. Try Re-screen.";
      else if (e.status === 400 && /api key/i.test(e.message)) msg = "AI screening could not sign in (check GEMINI_API_KEY).";
      else if (e.status === 401 || e.status === 403) msg = "AI screening could not sign in (check GEMINI_API_KEY).";
      else if (e.status === 404) msg = `The AI model "${MODEL()}" was not found. Set REC_AI_MODEL to a current Gemini model.`;
      else if (e.status === 429) msg = "AI screening is busy (rate limit or free-tier quota). Try Re-screen in a minute.";
      else if (e.status === 400) msg = "The AI could not read this resume (it may be too large or damaged).";
      else if (e.status === 0) msg = "AI screening could not be reached. Try Re-screen later.";
      else msg = `AI screening failed (${e.status}). Try Re-screen later.`;
    }
    console.error("[recruitment] screening failed:", e instanceof Error ? e.message : "unknown");
    return fail(msg);
  }
}
