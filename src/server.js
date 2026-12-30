require("dotenv").config();
const express = require("express");
const cors = require("cors");
const apiRoutes = require("./route/api");
const { resolveLanguage } = require("./middlewares/languageMiddleware");

const app = express();
const configuredOrigins = String(process.env.CLIENT_URL || "")
  .split(",")
  .map((origin) => origin.trim().replace(/\/+$/, ""))
  .filter(Boolean);
const allowedOrigins = new Set([
  "http://localhost:5173",
  ...configuredOrigins,
]);
const corsOptions = {
  origin(origin, callback) {
    if (!origin || allowedOrigins.has(origin)) {
      return callback(null, true);
    }
    return callback(new Error("Origin is not allowed by CORS"));
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: [
    "Content-Type",
    "Authorization",
    "Cache-Control",
    "Pragma",
    "X-Requested-With",
  ],
};

app.options("*", cors(corsOptions));
app.use(cors(corsOptions));

app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));

// Middleware ngôn ngữ vi / en
app.use(resolveLanguage);

// Routes
app.use("/api", apiRoutes);

const port = process.env.PORT || 8080;
app.listen(port, () => {
  console.log(`Backend Nodejs is running on the port: ${port}`);
});
