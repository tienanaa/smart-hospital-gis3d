# LOD 4 Three.js Interior & Spatial Placement Rules

> **Target:** AI Coding Assistants / Automated Scene Builders  
> **Scope:** Render mức chi tiết cao (LOD 4) bằng Three.js cho phòng, cửa ra vào và băng ghế khu vực hành lang/khoảng trống.

---
### Quy tắc bắt buộc & loại trừ theo loại phòng (Băng ghế LOD 4)
- **Bắt buộc đặt ghế:** Tất cả **phòng bệnh** và **phòng khám** có cửa mở ra khoảng trống **bắt buộc phải có băng ghế** đặt lệch sang một bên cửa (chừa khoảng trống trước cửa và khoảng trống phía trước ghế).
  - Nếu hai bên sát mép cửa không đủ chỗ, thuật toán phải tự động trượt vị trí dọc theo khoảng trống lân cận cửa hoặc dùng kích thước ghế gọn (`compactBench`) để đảm bảo vẫn bố trí được ghế mà không chắn cửa hay vùng cấm.
- **Cấm đặt ghế:** Tuyệt đối **không đặt băng ghế** tại **phòng phẫu thuật**, **phòng cấp cứu**, và **phòng hồi sức**, cũng như các khoảng trống giáp **cầu thang**, **thang máy**, **lối thoát hiểm**, hoặc vị trí bị phòng khác che chắn.

## 1. Quy tắc đặt cửa phòng (Door Placement)

1. **Vị trí trên biên giáp khoảng trống:**
   - Chỉ tạo cửa riêng tại các cạnh biên của phòng tiếp giáp trực tiếp với **khoảng trống / hành lang / sảnh mở** (`freeSpace` hoặc `corridor`).
   - Tuyệt đối không đặt cửa trên cạnh giáp tường kín, vách ngăn giữa hai phòng hoặc khối đặc.
2. **Hướng cửa:**
   - Mặt chính của cửa và hướng mở phải **quay ra phía khoảng trống bên ngoài** để dễ quan sát từ góc nhìn tổng thể lẫn góc nhìn dọc hành lang.
3. **Liên kết với Node mạng giao thông (`NetworkNode`):**
   - Cửa phải nằm ở vị trí **đối diện trực tiếp** (hoặc điểm chiếu vuông góc gần nhất) với `entryNode` dẫn đến phòng đó trên cùng cao độ sàn.
   - Nếu phòng có nhiều cạnh giáp khoảng trống, ưu tiên cạnh có vector pháp tuyến hướng về `entryNode` và khoảng cách ngắn nhất tới `entryNode`.
   - Tọa độ tâm cửa (`doorCenter`) phải được kẹp (clamp) trong đoạn thẳng cạnh phòng, cách hai đầu góc tường tối thiểu `doorMarginFromCorner + doorWidth / 2`.
4. **Vùng thông thủy trước cửa (`doorClearanceZone`):**
   - Bắt buộc tạo một vùng đệm hình chữ nhật phía trước cửa (hướng ra ngoài khoảng trống) có chiều rộng tối thiểu `doorWidth + 2 * sideSafetyMargin` và chiều sâu `doorClearanceDepth`.
   - Không bất kỳ vật thể nội thất nào được phép xâm phạm vùng này.

---

## 2. Quy tắc bố trí băng ghế (Bench Placement)

1. **Vị trí lệch sang một bên cửa:**
   - Băng ghế **không được nằm chắn trước cửa phòng** hoặc giao cắt với `doorClearanceZone`.
   - Phải dời băng ghế sang **bên trái hoặc bên phải** của cửa dọc theo mép tường giáp khoảng trống, giữ khoảng cách tối thiểu `benchSideGap` tính từ mép khung cửa.
2. **Khoảng trống phía trước băng ghế (`benchFrontClearance`):**
   - Mặt ngồi băng ghế hướng ra khoảng trống/lối đi.
   - Phía trước băng ghế bắt buộc phải có khoảng trống thông thoáng tối thiểu `benchFrontClearance` để người di chuyển không bị cản trở.
3. **Khu vực cấm đặt băng ghế (Exclusion Zones):**
   - **Cấm đặt cạnh giao thông đứng & thoát hiểm:** Không đặt băng ghế ở các khoảng trống tiếp giáp **cầu thang (`stairs`)**, **thang máy (`elevator`)**, hoặc **lối thoát hiểm (`exit`)** trong phạm vi bán kính/vùng đệm an toàn `transitExclusionBuffer`.
   - **Cấm đặt tại vị trí bị che chắn:** Kiểm tra va chạm hình học 2D/3D (`Box3` / footprint trên mặt bằng tầng) với toàn bộ các phòng khác, cột kết cấu và vách ngăn. Loại bỏ ngay vị trí nếu băng ghế bị phòng khác chắn hoặc giao cắt.
4. **Quy tắc Fallback (Bỏ qua nếu không hợp lệ):**
   - Nếu cả hai bên cửa (trái và phải) đều không tìm được vị trí thỏa mãn toàn bộ điều kiện trên, **không tạo/render băng ghế** cho cửa đó. Tuyệt đối không cố ép băng ghế vào vùng cấm.

---

## 3. Quy trình thực thi bắt buộc (Validation Pipeline)

Khi sinh code cho LOD 4, AI phải thực hiện tuần tự 4 bước sau:

1. **Bước 1 — Phân tích biên phòng & Node mạng:**
   - Tìm tất cả cạnh biên của phòng trên cùng cao độ sàn giáp với vùng `freeSpace`.
   - Chiếu `entryNode` của phòng lên các cạnh hợp lệ để xác định tọa độ `doorCenter` và hướng pháp tuyến hướng ra ngoài.
2. **Bước 2 — Xây dựng bản đồ vùng cấm (`ExclusionMap`):**
   - Đăng ký `doorClearanceZone` cho tất cả cửa đã tạo trên tầng.
   - Đăng ký vùng cấm quanh toàn bộ thực thể `stairs`, `elevator`, `exit` với biên an toàn `transitExclusionBuffer`.
   - Đăng ký bounding footprint của tất cả các phòng và khối kiến trúc khác.
3. **Bước 3 — Đánh giá ứng viên vị trí băng ghế (`evaluateBenchSlots`):**
   - Tạo tối đa 2 ứng viên (bên trái cửa, bên phải cửa) dọc theo cạnh giáp khoảng trống.
   - Kiểm tra đồng thời: nằm trong khoảng trống hợp lệ, không chạm `ExclusionMap`, đủ `benchFrontClearance`, không bị phòng khác chắn.
4. **Bước 4 — Khởi tạo Mesh Three.js:**
   - Chỉ sinh `THREE.Group` / `THREE.Mesh` cho cửa và các băng ghế vượt qua Bước 3.

---

## 4. Quy chuẩn kiến trúc code Three.js

- **Pure Functions:** Tách toàn bộ logic hình học (tính vị trí cửa, tạo vùng cấm, kiểm tra va chạm băng ghế) thành các hàm thuần (pure functions) độc lập với UI framework (React/Vue) và vòng lặp `requestAnimationFrame`.
- **Không Hardcode Magic Numbers:** Toàn bộ thông số kích thước (`doorWidth`, `doorClearanceDepth`, `benchSideGap`, `benchFrontClearance`, `transitExclusionBuffer`) phải được truyền qua object cấu hình `Lod4PlacementConfig`.
- **Tối ưu & Quản lý bộ nhớ:**
  - Tái sử dụng `BufferGeometry` và `Material` dùng chung cho cửa và băng ghế trên cùng tầng/tòa nhà.
  - Cung cấp hàm dọn dẹp (`dispose`) giải phóng toàn bộ geometry, material và texture khi ẩn LOD 4, chuyển tầng hoặc unmount scene.