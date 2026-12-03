import { Schema, model, Types } from "mongoose";

export interface ILearningProgress {
  userId: Types.ObjectId;
  lessonId: Types.ObjectId;
  isCompleted: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const LearningProgressSchema = new Schema<ILearningProgress>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    lessonId: { type: Schema.Types.ObjectId, ref: "Lesson", required: true, index: true },
    isCompleted: { type: Boolean, required: true, default: false },
  },
  { timestamps: true, versionKey: false }
);
LearningProgressSchema.index({ userId: 1, lessonId: 1 }, { unique: true });

export interface ISyllabusProgress {
  userId: Types.ObjectId;
  courseId: Types.ObjectId;
  itemKey: string;
  createdAt: Date;
  updatedAt: Date;
}

const SyllabusProgressSchema = new Schema<ISyllabusProgress>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    courseId: { type: Schema.Types.ObjectId, ref: "Course", required: true, index: true },
    itemKey: { type: String, required: true, maxlength: 200 },
  },
  { timestamps: true, versionKey: false }
);
SyllabusProgressSchema.index({ userId: 1, courseId: 1, itemKey: 1 }, { unique: true });

export interface IStudentNote {
  userId: Types.ObjectId;
  lessonId: Types.ObjectId;
  body: string;
  createdAt: Date;
  updatedAt: Date;
}

const StudentNoteSchema = new Schema<IStudentNote>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    lessonId: { type: Schema.Types.ObjectId, ref: "Lesson", required: true, index: true },
    body: { type: String, required: true, maxlength: 20_000 },
  },
  { timestamps: true, versionKey: false }
);
StudentNoteSchema.index({ userId: 1, lessonId: 1 }, { unique: true });

export const LearningProgressModel = model<ILearningProgress>("LearningProgress", LearningProgressSchema);
export const SyllabusProgressModel = model<ISyllabusProgress>("SyllabusProgress", SyllabusProgressSchema);
export const StudentNoteModel = model<IStudentNote>("StudentNote", StudentNoteSchema);
