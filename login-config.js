// Cấu hình đăng nhập. Để trống thì nút tương ứng báo "chưa cấu hình"; nút "Khách" luôn dùng được.
//
// GOOGLE:  https://console.cloud.google.com -> APIs & Services -> Credentials -> Create OAuth client ID
//          (loại "Web application"). Thêm vào "Authorized JavaScript origins": http://localhost:8000
//          (đúng địa chỉ chay-game.bat / chay-game.sh mở) và địa chỉ web thật nếu đưa game lên mạng.
// FACEBOOK: https://developers.facebook.com -> Create App -> thêm sản phẩm "Facebook Login".
//          Thêm domain/URL game vào phần cài đặt của app (Facebook yêu cầu HTTPS khi không phải localhost).
window.LOGIN_CONFIG = {
  googleClientId: '',   // dạng 1234567890-abc123.apps.googleusercontent.com
  facebookAppId: '',    // dạng 1234567890123456
  // BẠN BÈ: dán địa chỉ Firebase Realtime Database để gửi lời mời cả khi người kia offline + ID cố định (xem FRIEND-SETUP.md)
  friendDbUrl: '',      // dạng https://ten-du-an-default-rtdb.firebaseio.com
};
