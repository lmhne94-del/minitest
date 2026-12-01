// =====================================================================
// guide.js — NỘI DUNG "Hướng dẫn game" (menu chính). Sửa file này, không cần đụng menu.js.
//
// Mỗi dòng gồm: keys (cột bên trái) và text (cột bên phải).
// Viết {tên_phím} để tự lấy phím người chơi đang dùng (đổi phím trong Cài đặt thì hướng dẫn tự đổi theo).
// Các tên phím có sẵn: up, down, left, right, run, act, bag, use, rot, dig, torch, drop, book, map, save
// Phím cố định (chuột, Esc, C...) cứ viết chữ bình thường.
// Muốn thêm dòng mới: thêm một dòng { keys: '...', text: '...' }, nhớ dấu phẩy cuối dòng.
// =====================================================================
window.GAME_GUIDE = {
  title: 'Hướng dẫn game',
  rows: [
    { keys: '{up} {left} {down} {right}', text: 'Di chuyển (giữ {run} để chạy)' },
    { keys: 'Chuột trái', text: 'Đào, chặt, tấn công (phím phụ: {act})' },
    { keys: 'Chuột phải', text: 'Nhổ cây / lấp đất' },
    { keys: '{bag} hoặc C', text: 'Mở túi đồ' },
    { keys: '{use}', text: 'Tương tác (rương, lò, chợ…)' },
    { keys: '{rot} {dig} {torch} {drop}', text: 'Xoay · đào/lấp hầm · đuốc · vứt đồ' },
    { keys: '{book}', text: 'Sách phép (khi đã có)' },
    { keys: '{map}', text: 'Bản đồ' },
    { keys: '{save}', text: 'Lưu game vào ô thế giới đang chơi' },
    { keys: 'Esc', text: 'Đóng bảng / quay lại menu' },
  ],
  note: 'Đổi phím trong Cài đặt → Phím điều khiển',
};
