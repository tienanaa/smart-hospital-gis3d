import * as THREE from "three";

const fontSize = 44;
const lineHeight = fontSize * 1.2;
const padding = 14;
const maxLineChars = 18;
const font = `600 ${fontSize}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;

/** Chia tên phòng thành tối đa 2 dòng theo từ để nhãn không quá dài. */
function wrapLines(text: string): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length > maxLineChars && current) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  if (lines.length > 2) {
    const rest = lines.slice(1).join(" ");
    return [lines[0], rest.length > maxLineChars ? `${rest.slice(0, maxLineChars - 1)}…` : rest];
  }
  return lines;
}

/**
 * Tạo nhãn tên phòng (sprite luôn quay về phía camera) đặt phía trên khối phòng.
 * @param text   Tên hiển thị
 * @param center Tâm đáy phòng trong hệ toạ độ cục bộ của mesh phòng
 * @param roomWidth Bề ngang nhỏ nhất của phòng, để thu nhỏ nhãn cho vừa
 * @param top    Độ cao đặt nhãn (cục bộ)
 */
export function makeRoomLabel(text: string, center: THREE.Vector2, roomWidth: number, top: number) {
  const lines = wrapLines(text);
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) return null;

  context.font = font;
  const textWidth = Math.max(...lines.map((line) => context.measureText(line).width));
  canvas.width = Math.ceil(textWidth + padding * 2);
  canvas.height = Math.ceil(lines.length * lineHeight + padding * 2);

  // Đổi kích thước canvas sẽ reset context nên phải đặt lại font
  context.font = font;
  context.fillStyle = "rgba(15, 23, 42, 0.78)";
  context.beginPath();
  context.roundRect(0, 0, canvas.width, canvas.height, 16);
  context.fill();
  context.fillStyle = "#ffffff";
  context.textAlign = "center";
  context.textBaseline = "middle";
  lines.forEach((line, index) => {
    context.fillText(line, canvas.width / 2, padding + lineHeight * (index + 0.5));
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;

  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
  }));
  const aspect = canvas.width / canvas.height;
  // Chiều cao tối đa theo số dòng, thu nhỏ lại nếu nhãn rộng hơn phòng
  const maxHeight = 0.45 * lines.length + 0.2;
  const width = Math.min(maxHeight * aspect, Math.max(roomWidth * 0.95, 0.5));
  sprite.scale.set(width, width / aspect, 1);
  sprite.position.set(center.x, center.y, top + sprite.scale.y / 2 + 0.15);
  sprite.renderOrder = 10;
  sprite.name = "room-label";
  return sprite;
}
