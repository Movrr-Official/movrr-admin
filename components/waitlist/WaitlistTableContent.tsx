"use client";

import React, { useMemo } from "react";
import { Bike, List, MapPin, Users } from "lucide-react";
import { useSearchParams } from "next/navigation";

import { getWaitlistTableColumns } from "./WaitlistTableColumns";
import { DataTable } from "@/components/table/DataTable";
import { DataTableSkeleton } from "../skeletons/DataTableSkeleton";
import { DataTableToolbar } from "@/components/table/DataTableToolbar";
import { WaitlistEntry } from "@/types/types";
import { useDataTable } from "@/context/DataTableContext";

interface WaitlistTableProps {
  entries: WaitlistEntry[];
  isLoading: boolean;
  toolbar?: boolean;
  searchBar?: boolean;
  className?: string;
  refetchData?: () => void;
  isRefetching?: boolean;
}

// Internal content component that uses the context
export default function WaitlistTableContent({
  isLoading,
  toolbar = false,
  searchBar = true,
  className,
  refetchData,
  isRefetching = false,
}: Omit<WaitlistTableProps, "entries">) {
  const searchParams = useSearchParams();
  const searchValue = searchParams.get("search") || "";
  const {
    data: entries,
    filteredData,
    activeFilterCount,
  } = useDataTable();

  const tableColumns = useMemo(() => getWaitlistTableColumns(), []);
  const contacts = activeFilterCount > 0 ? filteredData : entries;
  const term = searchValue.trim().toLowerCase();
  const tableData = useMemo(() => term ? contacts.filter((contact) =>
    [contact.name, contact.email, contact.city].some((value) => value?.toLowerCase().includes(term)),
  ) : contacts, [contacts, term]);

  // Analytics data for dataSources
  const analyticsData = useMemo(() => {
    const totalSignups = tableData.length;
    const bikeOwners = tableData.filter(
      (entry) => entry.bike_ownership === "own",
    ).length;
    const planningBike = tableData.filter(
      (entry) => entry.bike_ownership === "planning",
    ).length;
    const noBike = tableData.filter(
      (entry) => entry.bike_ownership === "interested",
    ).length;

    // Top cities
    const cityCounts = tableData.reduce(
      (acc, entry) => {
        if (entry.city) {
          acc[entry.city] = (acc[entry.city] || 0) + 1;
        }
        return acc;
      },
      {} as Record<string, number>,
    );

    const topCities = (Object.entries(cityCounts) as [string, number][])
      .sort(([, a], [, b]) => b - a)
      .slice(0, 10);

    return {
      totalSignups,
      bikeOwners,
      planningBike,
      noBike,
      topCities,
    };
  }, [tableData]);

  // Data sources for export
  const dataSources = useMemo(
    () => [
      {
        id: "waitlist",
        name: "Contacts",
        description: "Audience contacts matching the current filters",
        data: tableData,
        icon: Users,
        color: "text-chart-2",
        bgColor: "bg-chart-2/10",
        borderColor: "border-chart-2/30",
      },
      {
        id: "cities",
        name: "City Analytics",
        description: "Geographic distribution and city statistics",
        data: analyticsData.topCities.map(([city, count]) => ({
          id: city,
          city,
          signups: count,
          created_at: new Date().toISOString(),
        })),
        icon: MapPin,
        color: "text-primary",
        bgColor: "bg-primary/10",
        borderColor: "border-primary/30",
      },
      {
        id: "bike_ownership",
        name: "Bike Ownership Data",
        description: "User bike ownership breakdown and statistics",
        data: [
          {
            category: "owns_bike",
            count: analyticsData.bikeOwners,
            percentage: Math.round(
              (analyticsData.bikeOwners / Math.max(1, analyticsData.totalSignups)) * 100,
            ),
          },
          {
            category: "planning_bike",
            count: analyticsData.planningBike,
            percentage: Math.round(
              (analyticsData.planningBike / Math.max(1, analyticsData.totalSignups)) * 100,
            ),
          },
          {
            category: "no_bike",
            count: analyticsData.noBike,
            percentage: Math.round(
              (analyticsData.noBike / Math.max(1, analyticsData.totalSignups)) * 100,
            ),
          },
        ],
        icon: Bike,
        color: "text-chart-3",
        bgColor: "bg-chart-3/10",
        borderColor: "border-chart-3/30",
      },
    ],
    [tableData, analyticsData],
  );

  const showLoading = isLoading;
  const rowCount = entries.length > 0 ? entries.length : 5;

  return (
    <>
      {toolbar && (
        <DataTableToolbar
          search={{
            enabled: true,
            placeholder: "Search contacts...",
          }}
          primaryFilterKeys={["registration", "audience", "city"]}
          export={{
            enabled: true,
            data: tableData,
            filename: "audience_contacts",
          }}
          batchExport={{
            enabled: true,
            dataSources: dataSources,
          }}
          scheduledExport={{
            enabled: false,
            dataSources: dataSources,
          }}
          refresh={{
            enabled: true,
            onRefresh: refetchData,
            isLoading: isRefetching,
          }}
        />
      )}

      {showLoading ? (
        <DataTableSkeleton
          title="Loading contacts"
          description="Fetching contacts..."
          rowCount={rowCount}
          columnCount={5}
          className={className}
        />
      ) : (
        <DataTable
          columns={tableColumns}
          data={tableData}
          searchFields={["name", "email", "city"]}
          searchParamKey="search"
          searchBar={searchBar}
          title="Contacts"
          description={`Audience contacts ({count} total)`}
          emptyStateTitle="No contacts"
          emptyStateDescription="No contacts match your search criteria. Try adjusting your filters or search terms."
          emptyStateIcon={List}
          className={className}
        />
      )}

    </>
  );
}
