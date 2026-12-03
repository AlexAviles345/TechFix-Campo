'use strict';

class ApiSuccessResponse {
  constructor(statusCode, message, data, meta) {
    this.error = false;
    this.statusCode = statusCode;
    this.message = message;
    this.data = data;
    if (meta !== undefined) this.meta = meta;
  }

  static success(data, message, meta, statusCode) {
    return new ApiSuccessResponse(
      statusCode || 200,
      message || 'Operación exitosa.',
      data,
      meta
    );
  }

  static created(data, message) {
    return new ApiSuccessResponse(
      201,
      message || 'Recurso creado exitosamente.',
      data
    );
  }

  static paginated(page, limit, total) {
    return {
      page: page,
      limit: limit,
      total: total,
      totalPages: Math.ceil(total / limit)
    };
  }
}

module.exports = ApiSuccessResponse;
