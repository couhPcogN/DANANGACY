import type { DataProvider, GetListParams, GetListResult, GetOneResult, CreateResult, UpdateResult, DeleteResult, RaRecord, GetManyResult, GetManyReferenceResult, GetManyParams, GetManyReferenceParams } from 'react-admin';

const API_BASE = '/api/admin';

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let msg = `Lỗi ${res.status}`;
    try {
      const data = await res.json();
      if (typeof data?.detail === 'string') msg = data.detail;
    } catch { /* ignore */ }
    throw new Error(msg);
  }
  // 204 No Content
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

function buildQuery(params: GetListParams): string {
  const { pagination, sort, filter } = params;
  const page = pagination?.page ?? 1;
  const perPage = pagination?.perPage ?? 10;
  const _start = (page - 1) * perPage;
  const _end = page * perPage;
  const q = new URLSearchParams({
    _start: String(_start),
    _end: String(_end),
    _sort: sort?.field ?? 'id',
    _order: sort?.order ?? 'ASC',
  });
  for (const [key, val] of Object.entries(filter ?? {})) {
    if (val !== undefined && val !== '') q.set(key, String(val));
  }
  return q.toString();
}

export const dataProvider: DataProvider = {
  async getList(resource, params): Promise<GetListResult> {
    const query = buildQuery(params);
    const res = await fetch(`${API_BASE}/${resource}?${query}`);
    const total = parseInt(res.headers.get('X-Total-Count') ?? '0', 10);
    const data = await handleResponse<RaRecord[]>(res);
    return { data, total };
  },

  async getOne(resource, { id }): Promise<GetOneResult> {
    const res = await fetch(`${API_BASE}/${resource}/${id}`);
    const data = await handleResponse<RaRecord>(res);
    return { data };
  },

  async getMany<RecordType extends RaRecord = RaRecord>(resource: string, { ids }: GetManyParams<RecordType>): Promise<GetManyResult<RecordType>> {
    const data = await Promise.all(
      ids.map(async (id) => {
        const res = await fetch(`${API_BASE}/${resource}/${id}`);
        return handleResponse<RecordType>(res);
      }),
    );
    return { data };
  },

  async getManyReference<RecordType extends RaRecord = RaRecord>(resource: string, params: GetManyReferenceParams): Promise<GetManyReferenceResult<RecordType>> {
    const { target, id } = params;
    const query = buildQuery(params as GetListParams);
    const res = await fetch(`${API_BASE}/${resource}?${query}&${target}=${id}`);
    const total = parseInt(res.headers.get('X-Total-Count') ?? '0', 10);
    const data = await handleResponse<RecordType[]>(res);
    return { data, total };
  },

  async create(resource, { data }): Promise<CreateResult> {
    const res = await fetch(`${API_BASE}/${resource}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    const created = await handleResponse<RaRecord>(res);
    return { data: created };
  },

  async update(resource, { id, data }): Promise<UpdateResult> {
    const res = await fetch(`${API_BASE}/${resource}/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    const updated = await handleResponse<RaRecord>(res);
    return { data: updated };
  },

  async updateMany(resource, { ids, data }) {
    await Promise.all(
      ids.map((id) =>
        fetch(`${API_BASE}/${resource}/${id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        }),
      ),
    );
    return { data: ids };
  },

  async delete(resource, { id }): Promise<DeleteResult> {
    const res = await fetch(`${API_BASE}/${resource}/${id}`, { method: 'DELETE' });
    const deleted = await handleResponse<RaRecord>(res);
    return { data: deleted };
  },

  async deleteMany(resource, { ids }) {
    await Promise.all(ids.map((id) => fetch(`${API_BASE}/${resource}/${id}`, { method: 'DELETE' })));
    return { data: ids };
  },
};

/** Upload a file to backend, returns the public URL. */
export async function uploadImage(file: File): Promise<string> {
  const form = new FormData();
  form.append('file', file);
  const res = await fetch(`${API_BASE}/upload`, { method: 'POST', body: form });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error((data as { detail?: string }).detail ?? `Upload thất bại (${res.status})`);
  }
  const { url } = (await res.json()) as { url: string };
  return url;
}
