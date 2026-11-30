/**
 * Recruitment is OFF unless REC_ENABLED=true. Off, every /recruitment page, the public /apply and /offer links and every
 * /api/recruitment route answer 404, so this code can be deployed before its tables exist (scripts/apply-0056-recruitment.sql) and switched
 * on once they do. The hub tile appears once the application (/recruitment) is added in Administrator → Applications.
 */
export const recEnabled = () => process.env.REC_ENABLED === "true";
