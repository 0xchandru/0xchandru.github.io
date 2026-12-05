import { z } from 'zod';

export const gmailConnectRequestSchema = z.object({
  includeSend: z.boolean().default(true),
  includeModify: z.boolean().default(false),
});

export const gmailListQuerySchema = z.object({
  direction: z.enum(['all', 'inbound', 'outbound']).default('all'),
  search: z.string().trim().max(160).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const gmailSendRequestSchema = z.object({
  to: z.string().trim().email('Valid recipient email is required').max(160),
  subject: z.string().trim().min(1, 'Subject is required').max(200),
  message: z.string().trim().min(1, 'Message body is required').max(20000),
  threadId: z.string().trim().max(200).optional(),
  inReplyToHeader: z.string().trim().max(255).optional(),
});

export const gmailModifyReadSchema = z.object({
  isRead: z.boolean(),
});

export const gmailDisconnectRequestSchema = z.object({
  purgeSyncedData: z.boolean().default(true),
});

export type GmailConnectRequest = z.infer<typeof gmailConnectRequestSchema>;
export type GmailListQuery = z.infer<typeof gmailListQuerySchema>;
export type GmailSendRequest = z.infer<typeof gmailSendRequestSchema>;
export type GmailModifyReadRequest = z.infer<typeof gmailModifyReadSchema>;
export type GmailDisconnectRequest = z.infer<typeof gmailDisconnectRequestSchema>;
