import { httpError } from '../utils/http.js';

export function validateBody(schema) {
  return function validateRequestBody(req, res, next) {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message
      }));
      return next(Object.assign(httpError(400, 'Request validation failed.'), { details }));
    }

    req.body = result.data;
    next();
  };
}
