# Co-op trên phòng tin học (chỉ cần trình duyệt)
1. Đưa thư mục lên GitHub -> Settings -> Pages -> Deploy from branch (main, /root). Mở https://<user>.github.io/<repo>/survival.html
2. Host: menu chính -> "Chơi Nhiều người" -> "Tạo phòng" -> chọn thế giới. Bảng 👥 trong game hiện mã phòng, danh sách người chơi + ping, host có nút Kick.
3. Khách: menu chính -> "Chơi Nhiều người" -> nhập mã phòng -> "Vào phòng".
(Nút 👥 trong game vẫn dùng được như cũ.)
Đồng bộ: seed, khối đặt/phá + máu cây/đá, vị trí người chơi, giờ ngày/đêm, zombie và thú hoang (host quyết định).
Chat: bấm T (máy tính) hoặc nút 💬 bên trái màn hình (điện thoại / iPad) để gõ, Enter gửi, Esc đóng; tin hiện 9 giây rồi mờ dần.
Cheat: host tích "Cho phép cheat" khi tạo phòng (mặc định tắt); khi bật chỉ host dùng được lệnh / và `, khách không bao giờ dùng được. Đơn chơi không bị ảnh hưởng.
Chiêu thức: người này tung chiêu (Lửa / Băng / Không Gian / Sét / Độc / Đất / Gió / Thánh Quang / Hắc Ám / Tự Nhiên, và phép thường) thì người kia thấy đủ hiệu ứng. Nhện đã đồng bộ (host quyết định, nhện chỉ đuổi host); đánh zombie / nhện / thú thì người kia thấy số sát thương + tia máu + hoạt ảnh bị đánh / cắn. Cần chạy qua http (GitHub Pages hoặc chay-game.bat), mở thẳng file:// thì chiêu không đồng bộ được.
Rương ngoài trời: host quyết định chỗ sinh; ai mở thì biến mất ở mọi máy; rương hiếm phải hạ hết zombie canh (khách cũng thấy lính canh).
Thời tiết: mưa / giông bão + sét đánh cùng chỗ + nhịp lớn của cây trồng theo host. Thiên thạch: rơi cùng chỗ, mảnh rơi chỉ sinh một lần (từ host).
Boss (Dung Nham, Băng Giá, Cá Sấu Đầm Lầy, Quái Vật Hầm Mỏ, Hỗn Nguyên Long Vương): host chạy AI và đuổi người chơi GẦN NHẤT (kể cả khách). Khách thấy boss, đánh được; chiêu boss đang gồng thì máy khách dựng lại hiệu ứng và tự tính sát thương lên chính mình, nên khách cũng bị đánh. Máu, thức tỉnh, cái chết theo host; rương báu và đồ rơi của boss cuối đồng bộ. Mỗi người tự đi vào hang / cổng (host và khách vào cùng một đấu trường thì thấy cùng boss).
Chưa đồng bộ: hầm mỏ (ô đào), nông trại chi tiết, thú nuôi, vòng sáng thiên thạch bên khách, chiêu Long Phi (lao) và mưa bùn của boss chỉ gây sát thương ở máy host, hồi sinh rồng. Host phải giữ tab mở.
Cheat: host tích "Cho phép cheat" khi tạo phòng (mặc định tắt); khi bật chỉ host dùng được lệnh / và `, khách không bao giờ dùng được. Đơn chơi không bị ảnh hưởng.
Chiêu thức: người này tung chiêu (Lửa / Băng / Không Gian / Sét / Độc / Đất / Gió / Thánh Quang / Hắc Ám / Tự Nhiên, và phép thường) thì người kia thấy đủ hiệu ứng. Nhện đã đồng bộ (host quyết định, nhện chỉ đuổi host); đánh zombie / nhện / thú thì người kia thấy số sát thương + tia máu + hoạt ảnh bị đánh / cắn. Cần chạy qua http (GitHub Pages hoặc chay-game.bat), mở thẳng file:// thì chiêu không đồng bộ được.
Rương ngoài trời: host quyết định chỗ sinh; ai mở thì biến mất ở mọi máy; rương hiếm phải hạ hết zombie canh (khách cũng thấy lính canh).
Thời tiết: mưa / giông bão + sét đánh cùng chỗ + nhịp lớn của cây trồng theo host. Thiên thạch: rơi cùng chỗ, mảnh rơi chỉ sinh một lần (từ host).
Boss ngoài trời (Dung Nham, Băng Giá, Cá Sấu Đầm Lầy): khách thấy boss, đánh được, máu và cái chết theo host. Đòn của boss (cầu lửa, vũng lửa, sóng) chỉ chạy và chỉ gây sát thương ở máy host.
Chưa đồng bộ: boss trong đấu trường (Quái Vật Mỏ, Hỗn Nguyên Long Vương), hầm mỏ, nông trại chi tiết, thú nuôi, vòng sáng thiên thạch (game-feel) bên khách. Zombie chỉ đuổi host. Host phải giữ tab mở.
Cần mạng cho phép WebRTC + unpkg.com + 0.peerjs.com.
