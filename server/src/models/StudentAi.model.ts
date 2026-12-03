import { Schema, model, Types } from "mongoose";

export type StudentAiRole = "user" | "assistant";
export type StudentAiMode = "ask" | "recap" | "practice";

export interface IStudentAiSource {
  order: number;
  title: string;
  heading?: string;
}

export interface IStudentAiMessage {
  userId: Types.ObjectId;
  courseId: Types.ObjectId;
  lessonId: Types.ObjectId;
  role: StudentAiRole;
  content: string;
  sources: IStudentAiSource[];
  mode?: StudentAiMode | null;
  createdAt: Date;
  updatedAt: Date;
}

const StudentAiSourceSchema = new Schema<IStudentAiSource>(
  {
    order: { type: Number, required: true, min: 1 },
    title: { type: String, required: true, maxlength: 240 },
    heading: { type: String, maxlength: 240 },
  },
  { _id: false, versionKey: false }
);

const StudentAiMessageSchema = new Schema<IStudentAiMessage>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    courseId: { type: Schema.Types.ObjectId, ref: "Course", required: true, index: true },
    lessonId: { type: Schema.Types.ObjectId, ref: "Lesson", required: true, index: true },
    role: { type: String, enum: ["user", "assistant"], required: true },
    content: { type: String, required: true, maxlength: 12_000 },
    sources: { type: [StudentAiSourceSchema], default: [] },
    mode: { type: String, enum: ["ask", "recap", "practice"], default: null },
  },
  { timestamps: true, versionKey: false }
);
StudentAiMessageSchema.index({ userId: 1, lessonId: 1, createdAt: 1 });
StudentAiMessageSchema.index({ role: 1, createdAt: 1 });
StudentAiMessageSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 86400 });

export interface IStudentAiFeedback {
  messageId: Types.ObjectId;
  userId: Types.ObjectId;
  rating: 1 | -1;
  reason?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const StudentAiFeedbackSchema = new Schema<IStudentAiFeedback>(
  {
    messageId: { type: Schema.Types.ObjectId, ref: "StudentAiMessage", required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    rating: { type: Number, enum: [1, -1], required: true },
    reason: { type: String, default: null, maxlength: 200 },
  },
  { timestamps: true, versionKey: false }
);
StudentAiFeedbackSchema.index({ messageId: 1, userId: 1 }, { unique: true });

export interface IQuizQuestion {
  id: string;
  q: string;
  options: string[];
  answer: number;
  explanation: string;
  topic: string;
}

export interface ILessonQuiz {
  lessonId: Types.ObjectId;
  contentHash: string;
  questions: IQuizQuestion[];
  createdAt: Date;
  updatedAt: Date;
}

const QuizQuestionSchema = new Schema<IQuizQuestion>(
  {
    id: { type: String, required: true, maxlength: 40 },
    q: { type: String, required: true, maxlength: 300 },
    options: { type: [String], required: true, validate: [(value: string[]) => value.length === 4, "A quiz question needs four options."] },
    answer: { type: Number, required: true, min: 0, max: 3 },
    explanation: { type: String, required: true, maxlength: 400 },
    topic: { type: String, required: true, maxlength: 60 },
  },
  { _id: false, versionKey: false }
);

const LessonQuizSchema = new Schema<ILessonQuiz>(
  {
    lessonId: { type: Schema.Types.ObjectId, ref: "Lesson", required: true, unique: true },
    contentHash: { type: String, required: true, maxlength: 128 },
    questions: { type: [QuizQuestionSchema], required: true, default: [] },
  },
  { timestamps: true, versionKey: false }
);

export interface IStudentQuizAttempt {
  userId: Types.ObjectId;
  lessonId: Types.ObjectId;
  score: number;
  total: number;
  weakTopics: string[];
  createdAt: Date;
  updatedAt: Date;
}

const StudentQuizAttemptSchema = new Schema<IStudentQuizAttempt>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    lessonId: { type: Schema.Types.ObjectId, ref: "Lesson", required: true, index: true },
    score: { type: Number, required: true, min: 0 },
    total: { type: Number, required: true, min: 1 },
    weakTopics: { type: [String], default: [] },
  },
  { timestamps: true, versionKey: false }
);
StudentQuizAttemptSchema.index({ userId: 1, lessonId: 1, createdAt: -1 });

export const StudentAiMessageModel = model<IStudentAiMessage>("StudentAiMessage", StudentAiMessageSchema);
export const StudentAiFeedbackModel = model<IStudentAiFeedback>("StudentAiFeedback", StudentAiFeedbackSchema);
export const LessonQuizModel = model<ILessonQuiz>("LessonQuiz", LessonQuizSchema);
export const StudentQuizAttemptModel = model<IStudentQuizAttempt>("StudentQuizAttempt", StudentQuizAttemptSchema);
