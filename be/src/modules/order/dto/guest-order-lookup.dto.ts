import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

const identitySchema = z
  .object({
    orderCode: z.string().trim().min(5).max(40),
    email: z.string().trim().email().max(254),
  })
  .strict();

export const requestGuestOrderLookupCodeSchema = identitySchema;
export const verifyGuestOrderLookupCodeSchema = identitySchema
  .extend({ code: z.string().regex(/^\d{6}$/) })
  .strict();

export class RequestGuestOrderLookupCodeDto extends createZodDto(
  requestGuestOrderLookupCodeSchema,
) {}
export class VerifyGuestOrderLookupCodeDto extends createZodDto(
  verifyGuestOrderLookupCodeSchema,
) {}
