import { z } from 'zod';
import { uuidSchema } from './common.js';

export const enquiryStatusSchema = z.enum(['new', 'read', 'replied', 'archived', 'spam']);

export const adminEnquiryListQuerySchema = z.object({
  status: z.enum(['all', 'new', 'read', 'replied', 'archived', 'spam']).default('all'),
  search: z.string().trim().max(160).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const adminEnquiryUpdateSchema = z
  .object({
    status: enquiryStatusSchema.optional(),
    adminNotes: z.string().max(4000).optional(),
  })
  .refine((val) => val.status !== undefined || val.adminNotes !== undefined, {
    message: 'At least one field must be provided',
  });

export const adminEnquiryReplySchema = z.object({
  subject: z.string().trim().min(2, 'Subject is required').max(200),
  message: z.string().trim().min(2, 'Reply body is required').max(10000),
  replyTo: z.string().trim().email().max(160).optional(),
});

export const adminMailListQuerySchema = z.object({
  direction: z.enum(['all', 'inbound', 'outbound']).default('all'),
  search: z.string().trim().max(160).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const adminMailReadUpdateSchema = z.object({
  isRead: z.boolean(),
});

export const adminMailSendSchema = z.object({
  to: z.string().trim().email('Valid recipient email is required').max(160),
  subject: z.string().trim().min(2, 'Subject is required').max(200),
  message: z.string().trim().min(2, 'Message body is required').max(10000),
  replyTo: z.string().trim().email().max(160).optional(),
  enquiryId: uuidSchema.optional(),
  threadId: uuidSchema.optional(),
});

export type EnquiryStatus = z.infer<typeof enquiryStatusSchema>;
export type AdminEnquiryListQuery = z.infer<typeof adminEnquiryListQuerySchema>;
export type AdminEnquiryUpdateRequest = z.infer<typeof adminEnquiryUpdateSchema>;
export type AdminEnquiryReplyRequest = z.infer<typeof adminEnquiryReplySchema>;
export type AdminMailListQuery = z.infer<typeof adminMailListQuerySchema>;
export type AdminMailReadUpdateRequest = z.infer<typeof adminMailReadUpdateSchema>;
export type AdminMailSendRequest = z.infer<typeof adminMailSendSchema>;
