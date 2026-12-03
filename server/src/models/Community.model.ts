import { Schema, model, Types } from "mongoose";

export interface IPost {
  legacyId?: string | null;
  title: string;
  body: string;
  tag?: string | null;
  authorId?: Types.ObjectId | null;
  isPinned: boolean;
  isLocked: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const PostSchema = new Schema<IPost>(
  {
    legacyId: { type: String, unique: true, sparse: true },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    body: { type: String, required: true, trim: true, maxlength: 5_000 },
    tag: { type: String, default: null, trim: true, lowercase: true, maxlength: 24, index: true },
    // An account deletion removes author content while retaining a neutral post
    // shell so other members' replies are not deleted with it.
    authorId: { type: Schema.Types.ObjectId, ref: "User", default: null, index: true },
    isPinned: { type: Boolean, default: false, index: true },
    isLocked: { type: Boolean, default: false },
  },
  { timestamps: true, versionKey: false }
);
PostSchema.index({ isPinned: -1, createdAt: -1 });
PostSchema.index({ authorId: 1, createdAt: -1 });

export interface IReply {
  legacyId?: string | null;
  body: string;
  postId: Types.ObjectId;
  authorId: Types.ObjectId;
  isAccepted: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const ReplySchema = new Schema<IReply>(
  {
    legacyId: { type: String, unique: true, sparse: true },
    body: { type: String, required: true, trim: true, maxlength: 3_000 },
    postId: { type: Schema.Types.ObjectId, ref: "Post", required: true },
    authorId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    isAccepted: { type: Boolean, default: false },
  },
  { timestamps: true, versionKey: false }
);
ReplySchema.index({ postId: 1, createdAt: 1 });
ReplySchema.index({ postId: 1, isAccepted: 1 });
ReplySchema.index({ postId: 1 }, { unique: true, partialFilterExpression: { isAccepted: true } });

export const PostModel = model<IPost>("Post", PostSchema);
export const ReplyModel = model<IReply>("Reply", ReplySchema);
