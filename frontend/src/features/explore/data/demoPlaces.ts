import { images } from '../../../config/images';
import type { Place } from '../types';

export const demoPlaces: Place[] = [
  {
    id: 'cham',
    name: 'Bảo tàng Điêu khắc Chăm',
    area: 'Hải Châu · Trung tâm',
    space: 'INDOOR',
    category: 'Văn hóa',
    characteristics: ['Trung tâm', 'Bảo tàng'],
    image: images.chamMuseum,
    address: '02 đường 2 Tháng 9, Đà Nẵng',
    lat: 16.0599,
    lng: 108.2226,
    description:
      'Khám phá các tác phẩm điêu khắc Chăm và những câu chuyện về nghệ thuật, tín ngưỡng qua bộ sưu tập hiện vật.',
  },
  {
    id: 'son-tra',
    name: 'Bán đảo Sơn Trà',
    area: 'Bán đảo Sơn Trà',
    space: 'OUTDOOR',
    category: 'Thiên nhiên',
    characteristics: ['Ven biển', 'Sinh thái'],
    image: images.sonTra,
    address: 'Bán đảo Sơn Trà, Đà Nẵng',
    lat: 16.098,
    lng: 108.276,
    description:
      'Không gian thiên nhiên ven biển với những điểm ngắm cảnh ngoạn mục. Khám phá cảnh quan Sơn Trà cùng hệ sinh thái của bán đảo.',
  },
  {
    id: 'cau-rong',
    name: 'Cầu Rồng',
    area: 'Bên sông Hàn',
    space: 'OUTDOOR',
    category: 'Kiến trúc',
    characteristics: ['Trung tâm', 'Bên sông'],
    image: images.dragonBridge,
    address: 'Sông Hàn, Đà Nẵng',
    lat: 16.0612,
    lng: 108.2279,
    description:
      'Biểu tượng kiến trúc đô thị bên sông Hàn, mang hình dáng rồng thời Lý hướng ra biển.',
  },
  {
    id: 'ngu-hanh-son',
    name: 'Ngũ Hành Sơn',
    area: 'Ngũ Hành Sơn',
    space: 'OUTDOOR',
    category: 'Thiên nhiên',
    characteristics: ['Tâm linh', 'Cảnh quan'],
    image: images.marbleMountains,
    address: 'Ngũ Hành Sơn, Đà Nẵng',
    lat: 16.0036,
    lng: 108.2628,
    description:
      'Quần thể núi đá, hang động và cảnh quan gắn với không gian tâm linh. Hành trình tham quan mở ra những góc nhìn về thiên nhiên và văn hóa.',
  },
  {
    id: 'bao-tang-dn',
    name: 'Bảo tàng Đà Nẵng',
    area: 'Văn hóa · Trung tâm',
    space: 'INDOOR',
    category: 'Văn hóa',
    characteristics: ['Trung tâm', 'Lịch sử'],
    image: images.daNangMuseum,
    address: '42–44 Bạch Đằng và 31 Trần Phú, Đà Nẵng',
    lat: 16.0748,
    lng: 108.224,
    description: 'Tìm hiểu lịch sử, văn hóa và thành phố Đà Nẵng qua các trưng bày tại cơ sở mới.',
  },
];
