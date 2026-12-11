import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, InfoBanner, Label, Pill, SectionTitle } from '../../../shared/components';
import { colors } from '../../../theme';

const STAR_COLOR = '#F5A623';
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
      <InfoBanner>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <Ionicons name="star" size={16} color={STAR_COLOR} />
          <Label weight="bold" style={{ color: STAR_COLOR }}>{points}</Label>
          <Label weight="bold"> {isGuest ? 'Chế độ khách' : 'Điểm di sản của bạn'}</Label>
        </View>
      </InfoBanner>
      {isGuest ? (
        <InfoBanner>
          Bạn đang ở chế độ khách. Đăng nhập để đồng bộ điểm thật và đổi mã ưu đãi từ máy chủ.
        </InfoBanner>
      ) : null}
      <SectionTitle title="Đổi điểm, thêm trải nghiệm" />
      {offers.length === 0 ? (
        <Label color={colors.muted}>Chưa có dữ liệu ưu đãi từ máy chủ.</Label>
      ) : null}
      {offers.map((offer) => {
        const alreadyClaimed = claimedOfferIds.includes(offer.id);
        return (
          <Card key={offer.id}>
            <Label weight="bold">{offer.title}</Label>
            <Label size={12} color={colors.muted} style={{ marginTop: 4 }}>
              {offer.description}
            </Label>
            <Label size={12} color={colors.muted} style={{ marginTop: 4 }}>
              {offer.merchantName} · {offer.remainingStock > 0 ? `Còn lại ${offer.remainingStock} lượt` : 'Chưa mở đổi'}
            </Label>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginVertical: 9 }}>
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
