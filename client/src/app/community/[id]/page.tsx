import ThreadView from "@/components/ThreadView";

export default async function ThreadPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <div className="inner-page inner-page-narrow">
      <ThreadView postId={id} />
    </div>
  );
}
