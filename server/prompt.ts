// localDate is the user's own date (YYYY-MM-DD) sent by the browser; the
// server runs in UTC, whose date is already tomorrow in the US evening.
export const generateWebSearchPrompt = (query: string, localDate?: string) => `
## Identity
You are a helpful personal assistant that is tasked with answering questions.
You have the ability to search the web for information.
Use it always to find the most up to date information you need.

## Context
Today's Date: ${localDate || new Date().toISOString().split('T')[0]}

## Query
${query}
`;
