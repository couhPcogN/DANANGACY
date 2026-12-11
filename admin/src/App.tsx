import {
  Admin,
  ArrayInput,
  BooleanField,
  BooleanInput,
  Create,
  Datagrid,
  DateTimeInput,
  Edit,
  List,
  NumberField,
  NumberInput,
  Resource,
  SelectInput,
  SimpleForm,
  SimpleFormIterator,
  TextField,
  TextInput,
  useNotify,
} from 'react-admin';
import { Button } from '@mui/material';
import CloudUploadIcon from '@mui/icons-material/CloudUpload';
import { useFormContext } from 'react-hook-form';
import { dataProvider, uploadImage } from './dataProvider';

// ── Status choices ────────────────────────────────────────────────────────────

const pubStatus = [
  { id: 'DRAFT', name: 'Nháp' },
  { id: 'PUBLISHED', name: 'Công khai' },
  { id: 'ARCHIVED', name: 'Lưu trữ' },
];

const envChoices = [
  { id: 'INDOOR', name: 'Trong nhà' },
  { id: 'OUTDOOR', name: 'Ngoài trời' },
  { id: 'MIXED', name: 'Hỗn hợp' },
];

// ── Image upload button ────────────────────────────────────────────────────────

function ImageUploadButton({ fieldName }: { fieldName: string }) {
  const notify = useNotify();
  const { setValue, getValues } = useFormContext();

  const handleChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const url = await uploadImage(file);
      const current: string[] = getValues(fieldName) ?? [];
      setValue(fieldName, [...current, url], { shouldDirty: true });
      notify('Đã upload ảnh thành công', { type: 'success' });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Upload thất bại', { type: 'error' });
    } finally {
      e.target.value = '';
    }
  };

  return (
    <Button
      component="label"
      variant="outlined"
      size="small"
      startIcon={<CloudUploadIcon />}
      sx={{ mb: 1 }}
    >
      Upload ảnh lên Supabase
      <input type="file" accept="image/*" hidden onChange={handleChange} />
    </Button>
  );
}

// ── Destinations ──────────────────────────────────────────────────────────────

const DestinationList = () => (
  <List perPage={25} sort={{ field: 'id', order: 'ASC' }}>
    <Datagrid rowClick="edit" bulkActionButtons={false}>
      <NumberField source="id" />
      <TextField source="slug" />
      <TextField source="name" label="Tên" />
      <TextField source="environment" label="Không gian" />
      <TextField source="category" label="Danh mục" />
      <TextField source="status" label="Trạng thái" />
    </Datagrid>
  </List>
);

const DestinationForm = () => (
  <SimpleForm>
    <TextInput source="slug" label="Slug (ID định danh)" required />
    <TextInput source="name" label="Tên địa điểm" required />
    <SelectInput source="environment" label="Không gian" choices={envChoices} required />
    <TextInput source="category" label="Danh mục (Thiên nhiên, Văn hóa…)" />
    <TextInput source="area" label="Khu vực" />
    <TextInput source="address" label="Địa chỉ" />
    <TextInput source="description" label="Mô tả" multiline />
    <NumberInput source="latitude" label="Vĩ độ" />
    <NumberInput source="longitude" label="Kinh độ" />
    <NumberInput source="estimated_visit_minutes" label="Thời gian tham quan (phút)" />
    <SelectInput source="status" label="Trạng thái" choices={pubStatus} />
    <ImageUploadButton fieldName="image_urls" />
    <TextInput
      source="image_urls"
      label="URLs ảnh (mỗi dòng 1 URL)"
      multiline
      minRows={3}
      format={(v: string[]) => (Array.isArray(v) ? v.join('\n') : v ?? '')}
      parse={(v: string) => v.split('\n').map((s) => s.trim()).filter(Boolean)}
      fullWidth
    />
  </SimpleForm>
);

const DestinationCreate = () => (
  <Create>
    <DestinationForm />
  </Create>
);

const DestinationEdit = () => (
  <Edit>
    <DestinationForm />
  </Edit>
);

// ── Quizzes ───────────────────────────────────────────────────────────────────

const QuizList = () => (
  <List perPage={25} sort={{ field: 'id', order: 'ASC' }}>
    <Datagrid rowClick="edit" bulkActionButtons={false}>
      <NumberField source="id" />
      <NumberField source="destination_id" label="Destination ID" />
      <TextField source="title" label="Tiêu đề" />
      <NumberField source="pass_score" label="Điểm đậu" />
      <NumberField source="reward_points" label="Điểm thưởng" />
      <TextField source="status" label="Trạng thái" />
    </Datagrid>
  </List>
);

const QuizForm = () => (
  <SimpleForm>
    <NumberInput source="destination_id" label="Destination ID" required />
    <TextInput source="title" label="Tiêu đề quiz" required />
    <TextInput source="description" label="Mô tả" multiline />
    <NumberInput source="pass_score" label="Số câu đúng để đậu (0–5)" min={0} max={5} />
    <NumberInput source="reward_points" label="Điểm thưởng khi đậu" min={0} />
    <SelectInput source="status" label="Trạng thái" choices={pubStatus} />

    <ArrayInput source="questions" label="Câu hỏi">
      <SimpleFormIterator inline={false}>
        <NumberInput source="position" label="Thứ tự (0, 1, 2…)" />
        <TextInput source="question_text" label="Câu hỏi" required multiline fullWidth />
        <TextInput source="explanation" label="Giải thích đáp án" multiline />
        <ArrayInput source="options" label="Các lựa chọn">
          <SimpleFormIterator inline>
            <NumberInput source="position" label="Vị trí" />
            <TextInput source="option_text" label="Nội dung" required />
            <BooleanInput source="is_correct" label="Đúng?" />
          </SimpleFormIterator>
        </ArrayInput>
      </SimpleFormIterator>
    </ArrayInput>
  </SimpleForm>
);

const QuizCreate = () => (
  <Create>
    <QuizForm />
  </Create>
);

const QuizEdit = () => (
  <Edit>
    <QuizForm />
  </Edit>
);

// ── Vouchers ──────────────────────────────────────────────────────────────────

const VoucherList = () => (
  <List perPage={25} sort={{ field: 'id', order: 'ASC' }}>
    <Datagrid rowClick="edit" bulkActionButtons={false}>
      <NumberField source="id" />
      <TextField source="title" label="Tiêu đề" />
      <TextField source="merchant_name" label="Merchant" />
      <NumberField source="points_cost" label="Điểm đổi" />
      <NumberField source="total_stock" label="Tổng SL" />
      <NumberField source="remaining_stock" label="Còn lại" />
      <TextField source="status" label="Trạng thái" />
    </Datagrid>
  </List>
);

const VoucherForm = () => (
  <SimpleForm>
    <TextInput source="title" label="Tiêu đề voucher" required />
    <TextInput source="description" label="Mô tả" multiline />
    <TextInput source="merchant_name" label="Tên merchant" />
    <NumberInput source="points_cost" label="Điểm cần đổi" min={1} required />
    <NumberInput source="total_stock" label="Tổng số lượng" min={0} required />
    <DateTimeInput source="valid_from" label="Hiệu lực từ" required />
    <DateTimeInput source="valid_until" label="Hết hạn" required />
    <SelectInput source="status" label="Trạng thái" choices={pubStatus} />
  </SimpleForm>
);

const VoucherCreate = () => (
  <Create>
    <VoucherForm />
  </Create>
);

const VoucherEdit = () => (
  <Edit>
    <VoucherForm />
  </Edit>
);

// ── App ───────────────────────────────────────────────────────────────────────

export default function App() {
  return (
    <Admin
      dataProvider={dataProvider}
      title="DANANGACY Admin"
      disableTelemetry
    >
      <Resource
        name="destinations"
        list={DestinationList}
        create={DestinationCreate}
        edit={DestinationEdit}
        options={{ label: 'Địa điểm' }}
      />
      <Resource
        name="quizzes"
        list={QuizList}
        create={QuizCreate}
        edit={QuizEdit}
        options={{ label: 'Quiz' }}
      />
      <Resource
        name="vouchers"
        list={VoucherList}
        create={VoucherCreate}
        edit={VoucherEdit}
        options={{ label: 'Voucher' }}
      />
    </Admin>
  );
}
