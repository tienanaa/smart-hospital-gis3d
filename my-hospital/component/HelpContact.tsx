"use client";

import { useState } from "react";

export default function HelpContact() {
  const [open, setOpen] = useState<"guide" | "contact" | null>(null);

  return (
    <div className="fixed bottom-4 right-4 z-30 flex flex-col items-end">
      {open && (
        <div className="mb-2 w-80 rounded-xl border border-gray-200 bg-white p-4 text-sm text-gray-700 shadow-2xl">
          <div className="mb-2 flex items-center justify-between border-b border-gray-100 pb-1.5">
            <span className="font-semibold text-gray-900">
              {open === "guide" ? "Hướng dẫn sử dụng" : "Thông tin liên hệ"}
            </span>
            <button
              type="button"
              onClick={() => setOpen(null)}
              className="text-xs text-gray-400 hover:text-gray-700"
            >
              ✕
            </button>
          </div>

          {open === "guide" ? (
            <ul className="list-disc space-y-1.5 pl-4 text-xs leading-relaxed">
              <li>
                <strong>Xem mô hình 3D:</strong> Thao tác nhấp kéo màn hình,
                phóng to thu nhỏ để xem cận cảnh; chọn từng tầng ở menu bên
                trái; mỗi phòng kèm theo tên ngay phía trên.
              </li>
              <li>
                <strong>Tìm phòng & chỉ đường:</strong> Nhập tên hoặc mã phòng
                vào ô <em>Tìm phòng hoặc chỉ đường...</em> ở góc trên bên phải.
              </li>
              <li>
                <strong>Thoát hiểm khi cháy:</strong> Bấm nút đỏ{" "}
                <strong>Thoát hiểm</strong> để tìm lối ra cầu thang bộ an toàn
                (thang máy sẽ tự động khóa).
              </li>
            </ul>
          ) : (
            <div className="space-y-1.5 text-xs leading-relaxed">
              <p>
                <strong>Cứu hỏa & CNCH:</strong>{" "}
                <span className="font-bold text-red-600">114</span>
              </p>
              <p>
                <strong>Cấp cứu y tế:</strong>{" "}
                <span className="font-bold text-red-600">115</span>
              </p>
              <p>
                <strong>Dịch vụ CSKH:</strong> Hotline: (028) 123 4567
              </p>
              <p>
                <strong>Hỗ trợ kỹ thuật:</strong> support@hospital-gis3d.edu.vn
              </p>
            </div>
          )}
        </div>
      )}

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setOpen(open === "guide" ? null : "guide")}
          className={`rounded-lg px-3.5 py-2 text-xs font-semibold shadow-lg transition ${
            open === "guide"
              ? "bg-teal-600 text-white"
              : "bg-white text-gray-800 hover:bg-gray-100"
          }`}
        >
          Hướng dẫn
        </button>
        <button
          type="button"
          onClick={() => setOpen(open === "contact" ? null : "contact")}
          className={`rounded-lg px-3.5 py-2 text-xs font-semibold shadow-lg transition ${
            open === "contact"
              ? "bg-teal-600 text-white"
              : "bg-white text-gray-800 hover:bg-gray-100"
          }`}
        >
          Liên hệ
        </button>
      </div>
    </div>
  );
}
