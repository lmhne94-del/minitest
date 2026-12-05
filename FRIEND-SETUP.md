# Cài máy chủ bạn bè (5 phút, miễn phí)
Cần để: gửi lời mời kết bạn khi người kia OFFLINE, và ID tài khoản cố định, không trùng nhau.
1. Vào https://console.firebase.google.com -> Add project (tắt Analytics cũng được).
2. Build -> Realtime Database -> Create Database -> chọn vùng gần nhất (Singapore) -> Start in locked mode.
3. Tab Rules, dán đoạn dưới rồi Publish:
```
{
  "rules": {
    "accounts": { "$id": { ".read": true, ".write": true } },
    "links":    { "$k":  { ".read": true, ".write": true } },
    "inbox":    { "$id": { ".read": true, ".write": true } }
  }
}
```
4. Copy địa chỉ ở đầu tab Data (dạng https://xxxx-default-rtdb.firebaseio.com) dán vào `friendDbUrl` trong login-config.js.
Lưu ý: luật trên mở cho mọi người (đủ cho game nhỏ của lớp). ID khách gắn với dữ liệu trình duyệt: xoá dữ liệu duyệt web / dùng máy khác sẽ thành tài khoản mới; đăng nhập Google/Facebook thì ID giữ nguyên trên mọi máy.
