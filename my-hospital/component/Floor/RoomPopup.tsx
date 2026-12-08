import { useEffect, useRef } from "react";
import { RoomDetails, roomName } from "./RoomDetails";
import type { Room } from "./types";

export function RoomPopup({ room, rooms, onSelect, onClose, onRouteFrom, onRouteTo }: {
  room?: Room;
  rooms: Room[];
  onSelect: (id: string) => void;
  onClose: () => void;
  /** Đặt phòng đang xem làm điểm bắt đầu / kết thúc (chỉ có khi phòng nối vào mạng lưới) */
  onRouteFrom?: (id: string) => void;
  onRouteTo?: (id: string) => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const title = room ? "Thông tin phòng" : "Danh sách phòng";

  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
  }, [title]);

  return (
    <section id="room-popup" role="dialog" aria-labelledby="room-popup-title"
      className="pointer-events-auto flex max-h-[min(95dvh,calc(100dvh-8rem))] min-h-0 w-full flex-col overflow-hidden rounded-2xl border flex-1 border-slate-200 bg-white shadow-2xl  sm:w-[22rem]">
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 px-4 py-2">
        <h2 id="room-popup-title" className="font-semibold text-slate-900">{title}</h2>
        <button ref={closeRef} type="button" onClick={onClose} aria-label="Đóng popup"
          className="grid size-9 place-items-center rounded-lg text-xl text-slate-700 hover:bg-slate-100">
          <span aria-hidden="true">×</span>
        </button>
      </header>
      <div key={room?.solid.solidid ?? "list"} className="min-h-0 overflow-y-auto overscroll-contain">
        {room ? <RoomDetails room={room} /> : (
          <ul className="space-y-1 p-2">
            {rooms.map((item) => (
              <li key={item.solid.solidid}>
                <button type="button" onClick={() => onSelect(item.solid.solidid)}
                  className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm text-slate-800 hover:bg-teal-50">
                  <span className="[overflow-wrap:anywhere]">{roomName(item)}</span>
                  <span className="shrink-0 text-xs text-slate-500">
                    {item.level === null ? "Chưa rõ tầng" : `Tầng ${item.level}`}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {room && onRouteFrom && onRouteTo && (
        <footer className="flex shrink-0 gap-2 border-t border-slate-200 p-3">
          <button type="button" onClick={() => onRouteFrom(room.solid.solidid)}
            className="flex-1 rounded-lg border border-green-700 px-3 py-2 text-sm font-semibold text-green-800 hover:bg-green-50">
            Đi từ đây
          </button>
          <button type="button" onClick={() => onRouteTo(room.solid.solidid)}
            className="flex-1 rounded-lg bg-teal-700 px-3 py-2 text-sm font-semibold text-white hover:bg-teal-800">
            Chỉ đường đến đây
          </button>
        </footer>
      )}
    </section>
  );
}
