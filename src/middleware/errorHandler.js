export function notFound(req, res, next) {
  const error = new Error(`Route not found: ${req.method} ${req.originalUrl}`);
  error.status = 404;
  next(error);
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  }

  if (error.code === 11000) {
    return res.status(409).json({
      error: { message: 'A record with the same unique value already exists.', requestId: req.id }
    });
  }

  if (error.name === 'ValidationError' || error.name === 'CastError') {
    return res.status(400).json({
      error: { message: 'The request contains invalid data.', requestId: req.id }
    });
  }

  const status = Number.isInteger(error.status) ? error.status : 500;
  if (status >= 500) {
    console.error(`[${req.id}]`, error);
  }

  return res.status(status).json({
    error: {
      message: status >= 500 ? 'An unexpected server error occurred.' : error.message,
      requestId: req.id,
      ...(error.details ? { details: error.details } : {})
    }
  });
}
