import * as z from "zod";
import { CATEGORIES, PRIORITIES, STATUSES } from "./constants";

// Trim and lowercase first, then validate, so a stray space doesn't fail the email check.
const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: "Enter a valid email address." }).max(160, { error: "Email is too long." }));

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, { error: "Password is required." }),
});

export const registerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, { error: "Name must be at least 2 characters." })
    .max(80, { error: "Name is too long." }),
  email: emailSchema,
  password: z
    .string()
    .min(8, { error: "Use at least 8 characters." })
    .regex(/[a-zA-Z]/, { error: "Include at least one letter." })
    .regex(/[0-9]/, { error: "Include at least one number." }),
});

export const createTicketSchema = z.object({
  title: z
    .string()
    .trim()
    .min(5, { error: "Title must be at least 5 characters." })
    .max(140, { error: "Keep the title under 140 characters." }),
  description: z
    .string()
    .trim()
    .min(10, { error: "Describe the issue in at least 10 characters." })
    .max(5000, { error: "Description is too long." }),
  priority: z.enum(PRIORITIES, { error: "Pick a priority." }),
  category: z.enum(CATEGORIES, { error: "Pick a category." }),
});

export const updateTicketSchema = z
  .object({
    status: z.enum(STATUSES).optional(),
    priority: z.enum(PRIORITIES).optional(),
    assigneeId: z.uuid().nullable().optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), {
    error: "Nothing to update.",
  });

export const commentSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, { error: "Write a comment first." })
    .max(2000, { error: "Comment is too long." }),
  isInternal: z.boolean().default(false),
});

export const ticketQuerySchema = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  status: z.enum(STATUSES).optional().catch(undefined),
  priority: z.enum(PRIORITIES).optional().catch(undefined),
  assignee: z.enum(["me", "unassigned"]).optional().catch(undefined),
  sort: z.enum(["newest", "oldest", "due"]).default("newest").catch("newest"),
  page: z.coerce.number().int().min(1).default(1).catch(1),
});

export type CreateTicketInput = z.infer<typeof createTicketSchema>;
export type UpdateTicketInput = z.infer<typeof updateTicketSchema>;
export type CommentInput = z.input<typeof commentSchema>;
export type TicketQuery = z.infer<typeof ticketQuerySchema>;

/** Turns URLSearchParams-like input into a plain object for ticketQuerySchema. */
export function parseTicketQuery(
  input: Record<string, string | string[] | undefined>,
): TicketQuery {
  const flat: Record<string, string> = {};
  for (const [key, value] of Object.entries(input)) {
    const v = Array.isArray(value) ? value[0] : value;
    if (v !== undefined && v !== "") flat[key] = v;
  }
  return ticketQuerySchema.parse(flat);
}
