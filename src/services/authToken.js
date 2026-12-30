const jwt = require("jsonwebtoken");

const TOKEN_ISSUER = "bookingcare";
const TOKEN_EXPIRATION = "8h";

const getJwtSecret = () => {
  const secret = process.env.JWT_SECRET;
  if (!secret || Buffer.byteLength(secret, "utf8") < 32) {
    const error = new Error(
      "JWT_SECRET must be configured with at least 32 bytes",
    );
    error.code = "JWT_SECRET_NOT_CONFIGURED";
    throw error;
  }
  return secret;
};

const createAccessToken = (user) =>
  jwt.sign({}, getJwtSecret(), {
    subject: String(user.id),
    issuer: TOKEN_ISSUER,
    expiresIn: TOKEN_EXPIRATION,
  });

module.exports = {
  TOKEN_ISSUER,
  getJwtSecret,
  createAccessToken,
};
