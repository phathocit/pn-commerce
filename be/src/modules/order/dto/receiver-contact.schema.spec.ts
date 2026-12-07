import { receiverEmailSchema, receiverPhoneSchema } from './receiver-contact.schema';

describe('receiver contact validation', () => {
  it.each(['0912345678', '+84912345678', '84 912 345 678', '(0912) 345-678'])('accepts a formatted Vietnamese phone number: %s', (value) => {
    expect(receiverPhoneSchema.safeParse(value).success).toBe(true);
  });

  it.each(['091234567', '+840912345678', '09012345678', '09012abc678'])('rejects an invalid Vietnamese phone number: %s', (value) => {
    expect(receiverPhoneSchema.safeParse(value).success).toBe(false);
  });

  it.each(['shop@example.test', 'sales@example.com'])('accepts a valid email: %s', (value) => {
    expect(receiverEmailSchema.safeParse(value).success).toBe(true);
  });

  it.each(['first..last@example.com', '.first@example.com', 'first@-example.com', 'first@example', 'first name@example.com'])('rejects an invalid email: %s', (value) => {
    expect(receiverEmailSchema.safeParse(value).success).toBe(false);
  });
});
