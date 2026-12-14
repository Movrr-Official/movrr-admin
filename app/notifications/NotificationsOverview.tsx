"use client";
import { EMPLOYEE_ROLE_OPTIONS } from "@/features/authorization/roleOptions";
import { ACCOUNT_DOMAINS, accountRoleLabel } from "@/features/identity/domain/accountDomains";

import { useMemo, useState, useTransition } from "react";
import { Bell, BellRing, CheckCircle, Megaphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PageHeader } from "@/components/PageHeader";
import { StatsCard } from "@/components/stats/StatsCard";
import { useAdminUser, useCapability } from "@/hooks/useAdminUser";
import { useToast } from "@/hooks/useToast";
import { useQuery } from "@tanstack/react-query";
import { createNotifications, getPendingNotificationSends, resumeNotificationSend } from "@/app/actions/notifications";
import {
  useNotificationStats,
  useNotificationsHistory,
} from "@/hooks/useNotificationsData";
import {
  NotificationStatusFilter,
  NotificationTarget,
  NotificationType,
  CreateNotificationInput,
} from "@/schemas";

const notificationTypeLabels: Record<NotificationType, string> = {
  campaign_assigned: "Campaign Assigned",
  campaign_completed: "Campaign Completed",
  route_assigned: "Route Assigned",
  route_completed: "Route Completed",
  system: "System",
  reward: "Reward",
  status: "Status Update",
};

const notificationTypeOptions: Array<{
  value: NotificationType;
  label: string;
}> = Object.entries(notificationTypeLabels).map(([value, label]) => ({
  value: value as NotificationType,
  label,
}));

const targetOptions: Array<{ value: NotificationTarget; label: string }> = [
  { value: "all", label: "All Users" },
  { value: "role", label: "By Role" },
  { value: "userIds", label: "Specific Users" },
];

const roleOptions = [...ACCOUNT_DOMAINS.map(domain => ({ value: domain, label: domain === "staff" ? "MOVRR Staff (all)" : accountRoleLabel(domain, domain) })), ...EMPLOYEE_ROLE_OPTIONS];

const statusOptions: Array<{ value: NotificationStatusFilter; label: string }> =
  [
    { value: "all", label: "All" },
    { value: "read", label: "Read" },
    { value: "unread", label: "Unread" },
  ];

export default function NotificationsOverview() {
  const { toast } = useToast();
  const [isSending, startTransition] = useTransition();

  const [operationId, setOperationId] = useState(() => crypto.randomUUID());
  const canSend = useCapability("notifications.send");
  const { data: adminUser } = useAdminUser();
  const recovery = useQuery({ queryKey: ["notificationSends", adminUser?.user_id], queryFn: getPendingNotificationSends, retry: false, enabled: canSend });
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [type, setType] = useState<NotificationType>("system");
  const [target, setTarget] = useState<NotificationTarget>("all");
  const [role, setRole] = useState<NonNullable<CreateNotificationInput["role"]>>("rider");
  const [userIdsInput, setUserIdsInput] = useState("");
  const [metadataInput, setMetadataInput] = useState("{}");
  const [respectPreferences, setRespectPreferences] = useState(true);

  const [statusFilter, setStatusFilter] =
    useState<NotificationStatusFilter>("all");
  const [typeFilter, setTypeFilter] = useState<"all" | NotificationType>("all");
  const [searchQuery, setSearchQuery] = useState("");

  const filters = useMemo(() => {
    return {
      status: statusFilter === "all" ? undefined : statusFilter,
      type: typeFilter === "all" ? undefined : typeFilter,
      searchQuery: searchQuery.trim() || undefined,
    };
  }, [searchQuery, statusFilter, typeFilter]);

  const { data: stats } = useNotificationStats();
  const {
    data: notifications,
    isLoading: isHistoryLoading,
    refetch: refetchHistory,
  } = useNotificationsHistory(filters);

  const handleSend = () => {
    if (!title.trim() || !message.trim()) {
      toast({
        title: "Missing fields",
        description: "Title and message are required.",
        variant: "destructive",
      });
      return;
    }

    let metadata: Record<string, any> = {};
    try {
      metadata = metadataInput.trim() ? JSON.parse(metadataInput) : {};
    } catch (error) {
      toast({
        title: "Invalid metadata",
        description: "Metadata must be valid JSON.",
        variant: "destructive",
      });
      return;
    }

    const userIds = userIdsInput
      .split(/\s|,|;|\n/)
      .map((id) => id.trim())
      .filter(Boolean);

    startTransition(async () => {
      const result = await createNotifications({
        operationId,
        title: title.trim(),
        message: message.trim(),
        type,
        target,
        role: target === "role" ? role : undefined,
        userIds: target === "userIds" ? userIds : undefined,
        metadata,
        respectPreferences,
      });

      if (!result.success) {
        toast({
          title: "Notification failed",
          description: result.error ?? "Unable to send notification.",
          variant: "destructive",
        });
        return;
      }

      toast({
        title: result.data.pendingCount ? "Notification send queued" : "Notification sent",
        description: `${result.data.createdCount} delivered; ${result.data.pendingCount} awaiting delivery.`,
      });

      setOperationId(crypto.randomUUID());
      void recovery.refetch();
      setTitle("");
      setMessage("");
      setUserIdsInput("");
      setMetadataInput("{}");
      refetchHistory();
    });
  };

  return (
    <div className="min-h-screen page-canvas">
      <div className="space-y-6 md:space-y-8">
        {canSend && recovery.isError && <p role="alert">Pending notification sends unavailable. Refresh before starting another send.</p>}
        {!!recovery.data?.length && <Card><CardHeader><CardTitle>Pending notification sends</CardTitle></CardHeader><CardContent className="space-y-3">
          {recovery.data.map(job => <div key={job.operationId} className="flex items-center justify-between gap-3"><span>{job.createdCount} delivered ? {job.pendingCount} pending</span><Button disabled={isSending || !canSend} onClick={() => startTransition(async () => {
            const result = await resumeNotificationSend(job.operationId);
            if (!result.success) toast({ title: "Delivery deferred", description: result.error, variant: "destructive" });
            await recovery.refetch(); void refetchHistory();
          })}>Resume delivery</Button></div>)}
        </CardContent></Card>}

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          <StatsCard
            title="Total Sent"
            value={stats?.total ?? 0}
            icon={Bell}
            size="mini"
          />
          <StatsCard
            title="Unread"
            value={stats?.unread ?? 0}
            icon={BellRing}
            size="mini"
          />
          <StatsCard
            title="Read"
            value={stats?.read ?? 0}
            icon={CheckCircle}
            size="mini"
          />
          <StatsCard
            title="Last 7 Days"
            value={stats?.last7Days ?? 0}
            icon={Megaphone}
            size="mini"
          />
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <Card className="border-border xl:col-span-1">
            <CardHeader>
              <CardTitle>Create Notification</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="notification-title">Title</Label>
                <Input id="notification-title"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="Short headline"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="notification-message">Message</Label>
                <Textarea id="notification-message"
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  placeholder="Write the notification message"
                  rows={4}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="notification-type">Type</Label>
                  <Select
                    value={type}
                    onValueChange={(value) =>
                      setType(value as NotificationType)
                    }
                  >
                    <SelectTrigger id="notification-type" className="w-full">
                      <SelectValue placeholder="Select type" />
                    </SelectTrigger>
                    <SelectContent>
                      {notificationTypeOptions.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="notification-target">Target</Label>
                  <Select
                    value={target}
                    onValueChange={(value) =>
                      setTarget(value as NotificationTarget)
                    }
                  >
                    <SelectTrigger id="notification-target" className="w-full">
                      <SelectValue placeholder="Select target" />
                    </SelectTrigger>
                    <SelectContent>
                      {targetOptions.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {target === "role" && (
                <div className="space-y-2">
                  <Label htmlFor="notification-role">Role</Label>
                  <Select
                    value={role}
                    onValueChange={(value) => setRole(value as NonNullable<CreateNotificationInput["role"]>)}
                  >
                    <SelectTrigger id="notification-role" className="w-full">
                      <SelectValue placeholder="Select role" />
                    </SelectTrigger>
                    <SelectContent>
                      {roleOptions.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              {target === "userIds" && (
                <div className="space-y-2">
                  <Label htmlFor="notification-users">User IDs</Label>
                  <Textarea id="notification-users"
                    value={userIdsInput}
                    onChange={(event) => setUserIdsInput(event.target.value)}
                    placeholder="Paste UUIDs separated by commas or new lines"
                    rows={3}
                  />
                </div>
              )}

              <div className="space-y-2">
                <Label htmlFor="notification-metadata">Metadata (JSON)</Label>
                <Textarea id="notification-metadata"
                  value={metadataInput}
                  onChange={(event) => setMetadataInput(event.target.value)}
                  placeholder='{"campaign_id": "..."}'
                  rows={3}
                />
              </div>

              <div className="flex items-center justify-between rounded-lg border border-border/60 px-3 py-2">
                <div>
                  <p className="text-sm font-medium">
                    Respect user preferences
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Skip users who opted out of notifications.
                  </p>
                </div>
                <Switch
                  checked={respectPreferences}
                  onCheckedChange={setRespectPreferences}
                />
              </div>

              <Button
                className="w-full"
                onClick={handleSend}
                disabled={isSending || !canSend}
              >
                {isSending ? "Sending..." : "Send Notification"}
              </Button>
            </CardContent>
          </Card>

          <Card className="border-border xl:col-span-2">
            <CardHeader className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div>
                <CardTitle>Notification History</CardTitle>
                <p className="text-sm text-muted-foreground">
                  Track delivery status and engagement across your audience.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Select
                  value={typeFilter}
                  onValueChange={(value) =>
                    setTypeFilter(value as "all" | NotificationType)
                  }
                >
                  <SelectTrigger className="w-[160px]">
                    <SelectValue placeholder="Type" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Types</SelectItem>
                    {notificationTypeOptions.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select
                  value={statusFilter}
                  onValueChange={(value) =>
                    setStatusFilter(value as NotificationStatusFilter)
                  }
                >
                  <SelectTrigger className="w-[140px]">
                    <SelectValue placeholder="Status" />
                  </SelectTrigger>
                  <SelectContent>
                    {statusOptions.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Input
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="Search notifications"
                  className="w-[200px]"
                />
              </div>
            </CardHeader>
            <CardContent>
              {isHistoryLoading ? (
                <p className="text-sm text-muted-foreground">
                  Loading notifications...
                </p>
              ) : notifications && notifications.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Recipient</TableHead>
                      <TableHead>Message</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Sent</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {notifications.map((notification) => (
                      <TableRow key={notification.id}>
                        <TableCell>
                          <div className="flex flex-col">
                            <span className="text-sm font-medium">
                              {notification.recipient?.name ||
                                notification.recipient?.email ||
                                notification.userId}
                            </span>
                            {notification.recipient?.email && (
                              <span className="text-xs text-muted-foreground">
                                {notification.recipient.email}
                              </span>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="max-w-[320px] space-y-1">
                            <p className="text-sm font-medium">
                              {notification.title}
                            </p>
                            <p className="text-xs text-muted-foreground line-clamp-2">
                              {notification.message}
                            </p>
                            {notification.metadata?.category === "database_operations" && (
                              <a href="/incidents" className="text-xs underline">Review database incident (MFA required)</a>
                            )}
                            {notification.metadata?.category === "ride_settlement_operations" && (
                              <a href="/incidents" className="text-xs underline">Review settlement incident (explicit MFA acknowledgement required)</a>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="secondary">
                            {notificationTypeLabels[notification.type]}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              notification.isRead ? "secondary" : "warning"
                            }
                          >
                            {notification.isRead ? "Read" : "Unread"}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          {new Date(notification.createdAt).toLocaleString()}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <p className="text-sm font-medium">No notifications yet</p>
                  <p className="text-xs text-muted-foreground max-w-sm">
                    Create a notification to start engaging riders and partners.
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
