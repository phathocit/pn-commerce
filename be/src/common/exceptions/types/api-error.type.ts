export type ApiErrorDetail = {
  field?: string;
  message: string;
  code?: string;
};

export type ApiErrorResponse = {
  requestId: string;
  success: false;
  statusCode: number;
  code: string;
  message: string;
  errors?: ApiErrorDetail[];
  path: string;
  timestamp: string;
};
