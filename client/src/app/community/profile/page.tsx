import ProfilePage from "@/components/ProfilePage";

export const metadata = {
  title: "Profile",
  robots: { index: false, follow: false },
};

export default function CommunityProfilePage() {
  return (
    <div className="inner-page inner-page-profile">
      <ProfilePage />
    </div>
  );
}
