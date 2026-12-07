import { z } from 'zod';

const emailPattern = /^[A-Z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?\.)+[A-Z]{2,63}$/i;
const vietnamPhonePattern = /^(?:0[1-9]\d{8}|\+?84[1-9]\d{8})$/;

export const receiverEmailSchema = z.string().trim().max(254).refine((value) => {
  const localPart = value.split('@', 1)[0];
  return localPart.length <= 64 && emailPattern.test(value);
}, 'Email không hợp lệ.');

export const receiverPhoneSchema = z.string().trim().max(24).refine((value) => {
  const normalized = value.replace(/[\s().-]/g, '');
  return vietnamPhonePattern.test(normalized);
}, 'Số điện thoại Việt Nam không hợp lệ.');
