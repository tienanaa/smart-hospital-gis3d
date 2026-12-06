"use client";

import { useEffect, useState } from "react";
import type { Room } from "./types";
import type { Database } from "@/lib/db/database.types";

type RoomInfo = Database["public"]["Tables"]["infor_solid"]["Row"];

export function roomName({ solid }: Room) {
  const { metadata, solidid } = solid;
  return metadata && typeof metadata === "object" && !Array.isArray(metadata) &&
    typeof metadata.name === "string" && metadata.name.trim()
    ? metadata.name.trim()
    : solidid;
}

export function RoomDetails({ room }: { room: Room }) {
  const [roomInfo, setRoomInfo] = useState<RoomInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const metadata = room.solid.metadata;
  const fields = metadata && typeof metadata === "object" && !Array.isArray(metadata)
    ? Object.entries(metadata).filter(([key, value]) => key !== "name" && value != null)
    : metadata != null ? [["Dữ liệu bổ sung", metadata] as const] : [];

  useEffect(() => {
    const controller = new AbortController();

    fetch(`/api/v1/room-info/${encodeURIComponent(room.solid.solidid)}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const result = await response.json() as { data?: RoomInfo; error?: string };
        if (!response.ok || !result.data) {
          throw new Error(result.error ?? "Không thể tải thông tin chi tiết của phòng.");
        }
        setRoomInfo(result.data);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setLoadError(error instanceof Error ? error.message : "Không thể tải thông tin chi tiết của phòng.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [room.solid.solidid]);

  return (
    <div aria-live="polite" className="p-4">
      <p className="text-lg font-semibold text-teal-800 [overflow-wrap:anywhere]">
        {roomInfo?.room_name ?? roomName(room)}
      </p>
      {loading && <p role="status" className="mt-2 text-sm text-slate-500">Đang tải thông tin chi tiết…</p>}
      {loadError && <p role="alert" className="mt-2 text-sm text-red-700">{loadError}</p>}
      <dl className="mt-3 divide-y divide-slate-100 text-sm">
        {[
          ["Mã phòng", room.solid.solidid],
          ["Tầng", roomInfo?.floor_level ?? room.level ?? "Chưa xác định"],
          ["Loại phòng", roomInfo?.room_type ?? room.solid.spacetype],
          ...(roomInfo ? [["Mô tả", roomInfo.description ?? "Chưa có mô tả"]] : []),
          ...fields,
        ].map(([label, value], index) => (
          <div key={index} className="py-2 [overflow-wrap:anywhere]">
            <dt className="text-slate-500">{label}</dt>
            <dd className="text-slate-900">{typeof value === "object" ? JSON.stringify(value) : String(value)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
