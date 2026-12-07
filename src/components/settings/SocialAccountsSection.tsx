import { ConnectedAccountsTab } from "@/components/publishing/ConnectedAccountsTab";

export function SocialAccountsSection() {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold tracking-tight">Connected accounts</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Connect the social accounts you post to. They show up as choices on the Publish step.
        </p>
      </div>
      <ConnectedAccountsTab />
    </div>
  );
}
