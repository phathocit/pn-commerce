import { browserApi } from "@/lib/http/browser-api";
import type { CustomerAddress, CustomerAddressInput } from "../types/customer-address.type";

const options = { cache: "no-store" as const };

export const customerAddressApi = {
  list() {
    return browserApi<CustomerAddress[]>("/customer-addresses", options);
  },
  create(input: CustomerAddressInput) {
    return browserApi<CustomerAddress>("/customer-addresses", {
      ...options,
      method: "POST",
      body: JSON.stringify(input),
    });
  },
  update(id: string, input: CustomerAddressInput) {
    return browserApi<CustomerAddress>(`/customer-addresses/${encodeURIComponent(id)}`, {
      ...options,
      method: "PATCH",
      body: JSON.stringify(input),
    });
  },
  setDefault(id: string) {
    return browserApi<CustomerAddress>(`/customer-addresses/${encodeURIComponent(id)}/default`, {
      ...options,
      method: "PATCH",
    });
  },
  remove(id: string) {
    return browserApi<{ message: string }>(`/customer-addresses/${encodeURIComponent(id)}`, {
      ...options,
      method: "DELETE",
    });
  },
};
