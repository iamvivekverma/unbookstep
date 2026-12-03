import { Types } from "mongoose";
import { PostModel, ReplyModel } from "../models/Community.model.js";
import { CourseModel } from "../models/Course.model.js";
import { LearningProgressModel } from "../models/Learning.model.js";
import { LessonModel, liveLessonFilter } from "../models/Lesson.model.js";
import { ReviewModel } from "../models/Review.model.js";
import { UserModel } from "../models/User.model.js";
import { forbidden, notFound } from "../utils/api-error.js";
import { paginationMeta } from "../utils/pagination.js";
import { op } from "../utils/mongo.js";

const authorSelect = "name avatarUrl";

export class CommunityService {
  static async listPosts(query: { tag?: string; page: number; limit: number }) {
    const filter = query.tag ? { tag: query.tag } : {};
    const [posts, total] = await Promise.all([
      PostModel.find(filter).populate("authorId", authorSelect).sort({ isPinned: -1, createdAt: -1 }).skip((query.page - 1) * query.limit).limit(query.limit).lean(),
      PostModel.countDocuments(filter),
    ]);
    const counts = await ReplyModel.aggregate<{ _id: Types.ObjectId; count: number }>([{ $match: { postId: { $in: posts.map((post) => post._id) } } }, { $group: { _id: "$postId", count: { $sum: 1 } } }]);
    const countByPost = new Map(counts.map((count) => [count._id.toString(), count.count]));
    return { items: posts.map((post) => this.shapePost(post, countByPost.get(post._id.toString()) ?? 0)), meta: paginationMeta(query.page, query.limit, total) };
  }

  static async getPost(postId: string) {
    const post = await PostModel.findById(postId).populate("authorId", authorSelect).lean();
    if (!post) throw notFound("Post");
    const replies = await ReplyModel.find({ postId }).populate("authorId", authorSelect).sort({ isAccepted: -1, createdAt: 1 }).lean();
    return { ...this.shapePost(post, replies.length), replies: replies.map((reply) => this.shapeReply(reply)) };
  }

  static async createPost(input: { title: string; body: string; tag?: string | null }, authorId: string) {
    const post = await PostModel.create({ ...input, tag: input.tag || null, authorId });
    return this.getPost(post._id.toString());
  }

  static async createReply(postId: string, body: string, authorId: string) {
    const post = await PostModel.findById(postId).select("isLocked").lean();
    if (!post) throw notFound("Post");
    if (post.isLocked) throw forbidden();
    await ReplyModel.create({ postId, body, authorId });
    return this.getPost(postId);
  }

  static async acceptReply(replyId: string, userId: string) {
    const reply = await ReplyModel.findById(replyId).lean();
    if (!reply) throw notFound("Reply");
    const post = await PostModel.findById(reply.postId).select("authorId").lean();
    if (!post) throw notFound("Post");
    if (!post.authorId || post.authorId.toString() !== userId) throw forbidden();
    await ReplyModel.updateMany({ postId: reply.postId }, { $set: { isAccepted: false } });
    await ReplyModel.updateOne({ _id: reply._id }, { $set: { isAccepted: true } });
    return this.getPost(reply.postId.toString());
  }

  static async listReviews(page: number, limit: number) {
    const filter = { isPublished: true };
    const [reviews, total] = await Promise.all([
      ReviewModel.find(filter).populate("authorId", authorSelect).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      ReviewModel.countDocuments(filter),
    ]);
    return { items: reviews.map((review) => ({ id: review._id.toString(), body: review.body, role: review.roleLabel ?? null, createdAt: review.createdAt, author: this.shapeAuthor(review.authorId) })), meta: paginationMeta(page, limit, total) };
  }

  /**
   * One review per person. Posting again edits the existing review and sends it back for
   * approval (otherwise an approved review could be swapped for spam afterwards).
   */
  static async createReview(body: string, authorId: string, role?: string) {
    const review = await ReviewModel.findOneAndUpdate(
      { authorId },
      { $set: { body, isPublished: false, roleLabel: role?.trim() || null } },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
    if (!review) throw notFound("Review");
    return { id: review._id.toString(), body: review.body, createdAt: review.createdAt, isPublished: review.isPublished };
  }

  static async listReviewsForAdmin(status: "pending" | "published" | "all", page: number, limit: number) {
    const filter = status === "all" ? {} : { isPublished: status === "published" };
    const [reviews, total] = await Promise.all([
      ReviewModel.find(filter).populate("authorId", authorSelect).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      ReviewModel.countDocuments(filter),
    ]);
    return {
      items: reviews.map((review) => ({ id: review._id.toString(), body: review.body, role: review.roleLabel ?? null, isPublished: review.isPublished, createdAt: review.createdAt, author: this.shapeAuthor(review.authorId) })),
      meta: paginationMeta(page, limit, total),
    };
  }

  static async deleteReview(reviewId: string): Promise<void> {
    const result = await ReviewModel.deleteOne({ _id: reviewId });
    if (!result.deletedCount) throw notFound("Review");
  }

  static async profile(userId: string) {
    const user = await UserModel.findById(userId).select("name email avatarUrl createdAt").lean();
    if (!user) throw notFound("Profile");
    const [posts, replies, courses] = await Promise.all([
      PostModel.find({ authorId: userId }).sort({ createdAt: -1 }).lean(),
      ReplyModel.find({ authorId: userId }).populate("postId", "title").sort({ createdAt: -1 }).lean(),
      CourseModel.find({ isPublished: true, archivedAt: null }).sort({ order: 1 }).lean(),
    ]);
    const postCounts = await ReplyModel.aggregate<{ _id: Types.ObjectId; count: number }>([{ $match: { postId: { $in: posts.map((post) => post._id) } } }, { $group: { _id: "$postId", count: { $sum: 1 } } }]);
    const completed = await LearningProgressModel.find({ userId, isCompleted: true }).select("lessonId").lean();
    const courseIds = courses.map((course) => course._id);
    const allLessons = await LessonModel.find(liveLessonFilter({ courseId: op({ $in: courseIds }) })).select("_id courseId").lean();
    const completedLessonIdSet = new Set(completed.map((progress) => progress.lessonId.toString()));

    const lessonsByCourse = new Map<string, { total: number; completed: number }>();
    for (const lesson of allLessons) {
      const cId = lesson.courseId.toString();
      const current = lessonsByCourse.get(cId) ?? { total: 0, completed: 0 };
      current.total++;
      if (completedLessonIdSet.has(lesson._id.toString())) {
        current.completed++;
      }
      lessonsByCourse.set(cId, current);
    }

    const learning = courses.map((course) => {
      const stats = lessonsByCourse.get(course._id.toString()) ?? { total: 0, completed: 0 };
      return { id: course._id.toString(), slug: course.slug, title: course.title, totalLessons: stats.total, completedLessons: stats.completed };
    });
    const countMap = new Map(postCounts.map((item) => [item._id.toString(), item.count]));
    return {
      user: { id: user._id.toString(), name: user.name, email: user.email, image: user.avatarUrl ?? null, createdAt: user.createdAt },
      posts: posts.map((post) => ({ id: post._id.toString(), title: post.title, tag: post.tag, createdAt: post.createdAt, replyCount: countMap.get(post._id.toString()) ?? 0 })),
      replies: replies.map((reply) => ({ id: reply._id.toString(), body: reply.body, isAccepted: reply.isAccepted, createdAt: reply.createdAt, postId: String(reply.postId?._id ?? reply.postId), postTitle: typeof reply.postId === "object" && "title" in reply.postId ? String(reply.postId.title) : "Discussion" })),
      learning: learning.map((course) => ({ id: course.id, slug: course.slug, title: course.title, totalVideos: course.totalLessons, completedVideos: course.completedLessons })),
    };
  }

  static async deletePost(postId: string, userId: string, isAdmin = false): Promise<void> {
    const post = await PostModel.findById(postId);
    if (!post) throw notFound("Post");
    if (!isAdmin && post.authorId?.toString() !== userId) throw forbidden();
    await Promise.all([
      PostModel.deleteOne({ _id: post._id }),
      ReplyModel.deleteMany({ postId: post._id }),
    ]);
  }

  static async deleteReply(replyId: string, userId: string, isAdmin = false): Promise<void> {
    const reply = await ReplyModel.findById(replyId);
    if (!reply) throw notFound("Reply");
    if (!isAdmin && reply.authorId?.toString() !== userId) throw forbidden();
    await ReplyModel.deleteOne({ _id: reply._id });
  }

  static async moderatePost(postId: string, updates: { isPinned?: boolean; isLocked?: boolean }): Promise<void> {
    const post = await PostModel.findByIdAndUpdate(postId, { $set: updates }, { new: true });
    if (!post) throw notFound("Post");
  }

  static async moderateReview(reviewId: string, isPublished: boolean): Promise<void> {
    const review = await ReviewModel.findByIdAndUpdate(reviewId, { $set: { isPublished } }, { new: true });
    if (!review) throw notFound("Review");
  }

  private static shapePost(post: { _id: Types.ObjectId; title: string; body: string; tag?: string | null; authorId?: unknown; isPinned: boolean; isLocked: boolean; createdAt: Date; updatedAt: Date }, replyCount: number) {
    return { id: post._id.toString(), title: post.title, body: post.body, tag: post.tag ?? null, authorId: this.authorId(post.authorId), isPinned: post.isPinned, isLocked: post.isLocked, createdAt: post.createdAt, updatedAt: post.updatedAt, replyCount, author: this.shapeAuthor(post.authorId) };
  }

  private static shapeReply(reply: { _id: Types.ObjectId; body: string; authorId: unknown; isAccepted: boolean; createdAt: Date }) {
    return { id: reply._id.toString(), body: reply.body, authorId: this.authorId(reply.authorId), isAccepted: reply.isAccepted, createdAt: reply.createdAt, author: this.shapeAuthor(reply.authorId) };
  }

  private static shapeAuthor(author: unknown) {
    if (typeof author === "object" && author !== null && "name" in author) {
      const item = author as { _id?: unknown; name?: string; avatarUrl?: string | null };
      return { id: item._id ? String(item._id) : undefined, name: item.name ?? "Un BookStep member", image: item.avatarUrl ?? null };
    }
    return { name: "Un BookStep member", image: null };
  }

  private static authorId(author: unknown): string | null {
    if (typeof author === "object" && author !== null && "_id" in author) return String((author as { _id: unknown })._id);
    return author ? String(author) : null;
  }
}
