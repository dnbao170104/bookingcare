const jwt = require("jsonwebtoken");
const db = require("../models");
const { TOKEN_ISSUER, getJwtSecret } = require("../services/authToken");

const authenticateToken = async (req, res, next) => {
  const authorization = req.get("authorization") || "";
  const [scheme, token, ...extra] = authorization.trim().split(/\s+/);

  if (scheme !== "Bearer" || !token || extra.length > 0) {
    return res.status(401).json({ errCode: 401, message: "Unauthorized" });
  }

  let secret;
  try {
    secret = getJwtSecret();
  } catch (error) {
    console.error("Authentication configuration error:", error.message);
    return res.status(500).json({
      errCode: -1,
      message: "Authentication is not configured",
    });
  }

  let payload;
  try {
    payload = jwt.verify(token, secret, { issuer: TOKEN_ISSUER });
  } catch (error) {
    return res.status(401).json({ errCode: 401, message: "Invalid token" });
  }

  if (
    typeof payload !== "object" ||
    typeof payload.sub !== "string" ||
    !/^\d+$/.test(payload.sub)
  ) {
    return res.status(401).json({ errCode: 401, message: "Invalid token" });
  }

  try {
    const user = await db.User.findByPk(Number(payload.sub), {
      attributes: ["id", "roleId", "isActive"],
    });

    if (!user || user.isActive === false || user.isActive === 0) {
      return res.status(401).json({ errCode: 401, message: "Unauthorized" });
    }

    req.authUser = user;
    return next();
  } catch (error) {
    console.error("Authentication lookup error:", error);
    return res.status(500).json({
      errCode: -1,
      message: "Unable to authenticate request",
    });
  }
};

const authorizeRole = (roleId) => (req, res, next) => {
  if (!req.authUser) {
    return res.status(401).json({ errCode: 401, message: "Unauthorized" });
  }

  const allowedRoles = Array.isArray(roleId) ? roleId : [roleId];
  if (!allowedRoles.includes(req.authUser.roleId)) {
    return res.status(403).json({ errCode: 403, message: "Forbidden" });
  }

  return next();
};

const optionalAuthenticateToken = (req, res, next) => {
  const authorization = req.get("authorization") || "";
  if (!authorization.trim()) return next();
  return authenticateToken(req, res, next);
};

module.exports = {
  authenticateToken,
  authorizeRole,
  optionalAuthenticateToken,
};
