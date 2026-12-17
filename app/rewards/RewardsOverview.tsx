"use client";

import { ChallengeManager } from "./ChallengeManager";
import { Economics } from "./Economics";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { motion, useMotionValue, useSpring } from "framer-motion";
import {
  Coins,
  Flame,
  Loader2,
  TrendingDown,
  Users,
  BarChart3,
  Activity,
  Target,
  Bike,
  Megaphone,
} from "lucide-react";
import { RewardsTable } from "@/components/rewards/RewardsTable";
import { RiderBalanceTable } from "@/components/rewards/RiderBalanceTable";
import {
  useRewardTransactions,
  useRewardStats,
  useRiderBalances,
} from "@/hooks/useRewardsData";
import { useStreakLeaderboard } from "@/hooks/useSessionAnalytics";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StatsCard } from "@/components/stats/StatsCard";
import { RewardCatalogPanel } from "@/components/rewards/RewardCatalogPanel";
import { ActiveFulfilmentsCrossLink } from "@/components/fulfilment/FulfilmentCrossLink";
import { parseRewardsSection } from "@/lib/adminIaRoutes";
import { useCapabilityState } from "@/hooks/useAdminUser";
import { ShopOperatingControl } from "@/components/rewards/ShopOperatingControl";

function sectionToTab(
  section: ReturnType<typeof parseRewardsSection>,
): string {
  switch (section) {
    case "catalog":
      return "catalog";
    case "wallet":
      return "balances";
    case "streak":
      return "streak";
    case "transactions":
      return "transactions";
    default:
      return "transactions";
  }
}

export default function RewardsOverview() {
  const { ready, allowed } = useCapabilityState("rewards.catalog.read");
  if (!ready) return <div className="py-12 text-sm text-muted-foreground">Loading rewards…</div>;
  // Security controllers can operate the launch gate without acquiring catalog
  // mutation or wallet access, or starting those unrelated queries.
  return allowed ? <RewardsOverviewContent /> : <ShopOperatingControl />;
}

function RewardsOverviewContent() {
  const searchParams = useSearchParams();
  const section = parseRewardsSection(searchParams.get("section"));
  const activeTab = sectionToTab(section);

  const {
    data: transactions,
    isLoading: isLoadingTransactions,
    isFetching: isFetchingTransactions,
    refetch: refetchTransactions,
  } = useRewardTransactions();
  const {
    data: balances,
    isLoading: isLoadingBalances,
    isFetching: isFetchingBalances,
    refetch: refetchBalances,
  } = useRiderBalances();
  const { data: stats } = useRewardStats();
  const { data: streakLeaders, isLoading: streakLoading } =
    useStreakLeaderboard(8);

  // Calculate comprehensive stats for rewards management
  const tiltX = useMotionValue(0);
  const tiltY = useMotionValue(0);
  const rotateX = useSpring(tiltX, { stiffness: 180, damping: 20 });
  const rotateY = useSpring(tiltY, { stiffness: 180, damping: 20 });
  const totalPointsAwarded = stats?.totalPointsAwarded ?? 0;
  const totalPointsRedeemed = stats?.totalPointsRedeemed ?? 0;
  const totalPointsOutstanding = stats?.totalPointsOutstanding ?? 0;
  const totalTransactions = stats?.totalTransactions ?? 0;

  // Calculate recent activity (last 7 days)
  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
  const recentTransactions =
    transactions?.filter((txn) => new Date(txn.createdAt) >= sevenDaysAgo)
      .length ?? 0;

  // Calculate redemption rate
  const redemptionRate =
    totalPointsAwarded > 0
      ? Math.round((totalPointsRedeemed / totalPointsAwarded) * 100)
      : 0;

  // Get top campaigns by points
  const topCampaigns =
    stats?.pointsByCampaign.sort((a, b) => b.points - a.points).slice(0, 3) ??
    [];

  // Get top riders by points
  const topRiders =
    stats?.pointsByRider.sort((a, b) => b.points - a.points).slice(0, 3) ?? [];

  const recentPayouts =
    transactions
      ?.filter((txn) => txn.type === "redeemed")
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      )
      .slice(0, 3) ?? [];

  return (
    <div className="space-y-6 md:space-y-8">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 md:gap-6">
          <motion.div
            className="xl:col-span-3 xl:row-span-2 min-h-[100px] mb-11"
            style={{ perspective: 1000 }}
            onMouseMove={(event) => {
              const bounds = event.currentTarget.getBoundingClientRect();
              const x = event.clientX - bounds.left;
              const y = event.clientY - bounds.top;
              const midX = bounds.width / 2;
              const midY = bounds.height / 2;
              const maxX = 14;
              const maxY = 15;
              const rotateXValue = ((y - midY) / midY) * maxX;
              const rotateYValue = ((x - midX) / midX) * maxY;
              tiltX.set(rotateXValue);
              tiltY.set(rotateYValue);
            }}
            onMouseLeave={() => {
              tiltX.set(0);
              tiltY.set(0);
            }}
          >
            <motion.div
              className="h-full overflow-hidden min-h-[100px] rounded-xl border border-border bg-primary text-primary-foreground shadow-none"
              style={{ rotateX, rotateY, transformStyle: "preserve-3d" }}
            >
              <div className="h-full flex flex-col items-center justify-center text-center gap-5 p-6 md:p-8">
                <p className="text-base md:text-lg font-semibold text-primary-foreground/80">
                  Total Points Awarded
                </p>
                <div className="text-5xl md:text-6xl font-bold">
                  {totalPointsAwarded.toLocaleString()}
                </div>
                <div className="px-3 py-1 rounded-full bg-primary-foreground/15 text-sm font-semibold text-primary-foreground">
                  Lifetime total
                </div>
              </div>
            </motion.div>
          </motion.div>

          <div className="xl:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-4 md:gap-6">
            <StatsCard
              title="Total Points Redeemed"
              value={totalPointsRedeemed}
              icon={TrendingDown}
              trend={{
                value: redemptionRate,
                type: "increase",
              }}
              size="mini"
            />

            <StatsCard
              title="Outstanding Balance"
              value={totalPointsOutstanding}
              icon={Coins}
              size="mini"
            />

            <StatsCard
              title="Redemption Rate"
              value={`${redemptionRate}%`}
              icon={Target}
              size="mini"
            />

            <StatsCard
              title="Total Transactions"
              value={totalTransactions}
              icon={Activity}
              size="mini"
            />

            {/* Ride Mode Split — Standard Ride vs Boosted Ride */}
            <StatsCard
              title="Standard Ride Points"
              value={(stats?.standardRidePoints ?? 0).toLocaleString()}
              icon={Bike}
              description="Earned via standard rides"
              size="mini"
            />

            <StatsCard
              title="Boosted Ride Points"
              value={(stats?.boostedRidePoints ?? 0).toLocaleString()}
              icon={Megaphone}
              description="Earned via campaign assignments"
              size="mini"
            />
          </div>

          <Card className="border-border animate-slide-up xl:col-span-3 xl:row-span-2 h-full">
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <BarChart3 className="h-5 w-5" />
                Points by Boosted Ride
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                Points earned via campaign assignments
              </p>
            </CardHeader>
            <CardContent>
              {topCampaigns.length > 0 ? (
                <div className="space-y-3">
                  {topCampaigns.map((campaign, index) => (
                    <div
                      key={campaign.campaignId}
                      className="flex items-center justify-between p-3 rounded-lg bg-muted/30"
                    >
                      <div className="flex items-center gap-3">
                        <div className="flex items-center justify-center w-8 h-8 rounded-full bg-primary/10 text-primary font-semibold">
                          {index + 1}
                        </div>
                        <div>
                          <p className="text-sm font-medium">
                            {campaign.campaignName}
                          </p>
                          <p className="text-xs text-muted-foreground font-mono">
                            {campaign.campaignId}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Coins className="h-4 w-4 text-warning" />
                        <span className="text-sm font-semibold">
                          {campaign.points.toLocaleString()}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No campaign data available
                </p>
              )}
            </CardContent>
          </Card>
        </div>

      <ActiveFulfilmentsCrossLink />
      <Economics />
      <ChallengeManager />

        {/* Main Content Row - Tables + Insights */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 md:gap-6">
          <div className="xl:col-span-9">
            {/* Tabs for Transaction History and Balance Management */}
            <Tabs value={activeTab} className="w-full">
              <TabsList className="grid w-full max-w-[740px] grid-cols-4">
                <TabsTrigger value="transactions" asChild>
                  <Link href="/rewards?section=transactions">
                    Transaction History
                  </Link>
                </TabsTrigger>
                <TabsTrigger value="balances" asChild>
                  <Link href="/rewards?section=wallet">Balance Management</Link>
                </TabsTrigger>
                <TabsTrigger value="catalog" asChild>
                  <Link href="/rewards?section=catalog">Reward Catalog</Link>
                </TabsTrigger>
                <TabsTrigger value="streak" asChild>
                  <Link href="/rewards?section=streak">
                    <Flame className="h-3.5 w-3.5 mr-1.5 text-warning" />
                    Streak Leaders
                  </Link>
                </TabsTrigger>
              </TabsList>

              {/* Transaction History Tab */}
              <TabsContent value="transactions" className="space-y-4 mt-4">
                <RewardsTable
                  transactions={transactions || []}
                  isLoading={isLoadingTransactions}
                  searchBar={false}
                  refetchData={refetchTransactions}
                  isRefetching={isFetchingTransactions}
                />
              </TabsContent>

              {/* Balance Management Tab */}
              <TabsContent value="balances" className="space-y-4 mt-4">
                <RiderBalanceTable
                  balances={balances || []}
                  isLoading={isLoadingBalances}
                  searchBar={false}
                  refetchData={refetchBalances}
                  isRefetching={isFetchingBalances}
                />
              </TabsContent>

              <TabsContent value="catalog" className="space-y-4 mt-4">
                <RewardCatalogPanel />
              </TabsContent>

              <TabsContent value="streak" className="space-y-4 mt-4">
                <Card className="border-border">
                  <CardHeader>
                    <CardTitle className="text-base font-semibold flex items-center gap-2">
                      <Flame className="h-4 w-4 text-warning" />
                      Top Streak Earners
                    </CardTitle>
                    <p className="text-xs text-muted-foreground mt-1">
                      Riders ranked by total streak bonus points earned. Streak
                      bonuses are awarded when riders complete sessions on
                      consecutive days.
                    </p>
                  </CardHeader>
                  <CardContent>
                    {streakLoading ? (
                      <div className="flex items-center justify-center py-8">
                        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                      </div>
                    ) : !streakLeaders?.length ? (
                      <div className="py-8 text-center text-muted-foreground">
                        <Flame className="h-8 w-8 mx-auto mb-2 opacity-30" />
                        <p className="text-sm">No streak data yet.</p>
                        <p className="text-xs mt-1">
                          Streak bonuses appear here once riders earn them.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {streakLeaders.map((leader, i) => (
                          <div
                            key={leader.riderId}
                            className="flex items-center justify-between rounded-lg border border-border/50 bg-muted/30 px-4 py-3"
                          >
                            <div className="flex items-center gap-3">
                              <div
                                className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold ${ i === 0 ? "bg-warning/15 text-warning dark:bg-warning/15 dark:text-warning" : i === 1 ? "bg-muted text-muted-foreground dark:bg-card dark:text-muted-foreground" : i === 2 ? "bg-warning/15 text-warning dark:bg-warning/15 dark:text-warning" : "bg-muted text-muted-foreground" }`}
                              >
                                {i + 1}
                              </div>
                              <div>
                                <p className="text-sm font-medium">
                                  {leader.riderName}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  {leader.streakBonusCount} streak{" "}
                                  {leader.streakBonusCount === 1
                                    ? "bonus"
                                    : "bonuses"}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <Flame className="h-3.5 w-3.5 text-warning" />
                              <span className="text-sm font-semibold text-warning dark:text-warning">
                                +{leader.totalStreakPoints.toLocaleString()} pts
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>
          </div>

          <div className="xl:col-span-3 space-y-4 md:space-y-6">
            {/* Top Riders by Points */}
            <Card className="border-border animate-slide-up">
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                  <Users className="h-5 w-5" />
                  Top Riders by Points
                </CardTitle>
              </CardHeader>
              <CardContent>
                {topRiders.length > 0 ? (
                  <div className="space-y-3">
                    {topRiders.map((rider, index) => (
                      <div
                        key={rider.riderId}
                        className="flex items-center justify-between p-3 rounded-lg bg-muted/30"
                      >
                        <div className="flex items-center gap-3">
                          <div className="flex items-center justify-center w-8 h-8 rounded-full bg-primary/10 text-primary font-semibold">
                            {index + 1}
                          </div>
                          <div>
                            <p className="text-sm font-medium">
                              {rider.riderName}
                            </p>
                            <p className="text-xs text-muted-foreground font-mono">
                              {rider.riderId}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Coins className="h-4 w-4 text-warning" />
                          <span className="text-sm font-semibold">
                            {rider.points.toLocaleString()}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    No rider data available
                  </p>
                )}
              </CardContent>
            </Card>

            {/* Recent Payouts */}
            <Card className="border-border animate-slide-up">
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                  <Coins className="h-5 w-5" />
                  Recent Payouts
                </CardTitle>
              </CardHeader>
              <CardContent>
                {recentPayouts.length > 0 ? (
                  <div className="space-y-3">
                    {recentPayouts.map((payout) => (
                      <div
                        key={payout.id}
                        className="flex items-center justify-between p-3 rounded-lg bg-muted/30"
                      >
                        <div className="space-y-1">
                          <p className="text-sm font-medium">Redeemed</p>
                          <p className="text-xs text-muted-foreground">
                            {new Date(payout.createdAt).toLocaleDateString()}
                          </p>
                        </div>
                        <span className="text-sm font-semibold">
                          {Math.abs(payout.points).toLocaleString()} pts
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    No recent payouts
                  </p>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
    </div>
  );
}
