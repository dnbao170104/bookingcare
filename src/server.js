require("dotenv").config();
const express = require("express");
const cors = require("cors");
const apiRoutes = require("./route/api");
const { resolveLanguage } = require("./middlewares/languageMiddleware");

const app = express();

app.use(
  cors({
    origin: "http://localhost:5173",
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  }),
);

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
