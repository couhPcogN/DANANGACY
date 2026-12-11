import { View } from 'react-native';
import { Button, Card, InfoBanner, Label, Pill, SectionTitle } from '../../../shared/components';
import { colors } from '../../../theme';
import type { VoucherOfferItem } from '../types';

type RewardsContentProps = {
  points: number;
  offers: VoucherOfferItem[];
  claimedOfferIds: number[];
  isGuest: boolean;
  onSelectOffer: (offerId: number) => void;
};

export function RewardsContent({
  points,
  offers,
  claimedOfferIds,
  isGuest,
  onSelectOffer,
}: RewardsContentProps) {
  return (
    <>
      <InfoBanner icon="extension-puzzle-outline">
        ĐIỂM DI SẢN CỦA BẠN{'\n'}
        {points} điểm · {isGuest ? 'Chế độ khách (mô phỏng)' : 'Số dư ví tài khoản'}
      </InfoBanner>
      <InfoBanner>
        {isGuest
          ? 'Bạn đang ở chế độ khách. Đăng nhập để đồng bộ điểm thật và đổi mã ưu đãi từ máy chủ.'
          : 'Tất cả ưu đãi phục vụ trải nghiệm đồ án, không có giá trị thanh toán tại đối tác thực tế.'}
      </InfoBanner>
      <SectionTitle title="Đổi điểm, thêm trải nghiệm" />
      {offers.map((offer) => {
        const alreadyClaimed = claimedOfferIds.includes(offer.id);
        return (
          <Card key={offer.id}>
            <Label weight="bold">{offer.title}</Label>
            <Label size={12} color={colors.muted} style={{ marginTop: 4 }}>
              {offer.description}
            </Label>
            <Label size={12} color={colors.muted} style={{ marginTop: 4 }}>
              {offer.merchantName} · Còn lại {offer.remainingStock} lượt
            </Label>
            <View style={{ flexDirection: 'row', gap: 8, marginVertical: 9 }}>
              <Pill title={`${offer.pointsCost} điểm`} selected />
              {alreadyClaimed ? <Pill title="Đã đổi" tone="green" /> : null}
            </View>
            <Button
              title={alreadyClaimed ? 'Đã đổi · Xem chi tiết' : 'Xem ưu đãi'}
              kind="secondary"
              onPress={() => onSelectOffer(offer.id)}
            />
          </Card>
        );
      })}
    </>
  );
}
