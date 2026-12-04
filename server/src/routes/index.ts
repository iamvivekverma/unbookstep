import { Router } from "express";
import authRoutes from "./auth.routes.js";
import mentorRoutes from "./mentor.routes.js";
import courseRoutes from "./course.routes.js";
import mongoose from "mongoose";
import communityRoutes from "./community.routes.js";
import learningRoutes from "./learning.routes.js";
import adminRoutes from "./admin.routes.js";
import studentAiRoutes from "./student-ai.routes.js";
import adminAiRoutes from "./admin-ai.routes.js";
import mediaRoutes from "./media.routes.js";

const apiRouter = Router();

apiRouter.use("/auth", authRoutes);
apiRouter.use("/mentors", mentorRoutes);
apiRouter.use("/courses", courseRoutes);
apiRouter.use("/learning", learningRoutes);
apiRouter.use("/admin", adminRoutes);
apiRouter.use("/admin/ai", adminAiRoutes);
apiRouter.use("/assistant", studentAiRoutes);
apiRouter.use("/media", mediaRoutes);
apiRouter.use("/", communityRoutes);

apiRouter.get("/health/live", (_req, res) => {
  res.json({ ok: true, data: { status: "live", timestamp: new Date().toISOString() } });
});

apiRouter.get("/health/ready", (_req, res) => {
  const ready = mongoose.connection.readyState === 1;
  res.status(ready ? 200 : 503).json({ ok: ready, data: { status: ready ? "ready" : "not_ready", database: mongoose.connection.readyState } });
});

export default apiRouter;
