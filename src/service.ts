import fs from "node:fs";
import path from "node:path";
import { XhsApiClient } from "./api";
import { getAppPaths } from "./state";
import {
  createSearchId,
  parseNoteUrl,
  parseUserUrl,
  sanitizeFileName
} from "./utils";

type AnyRecord = Record<string, any>;

function dataOf<T = AnyRecord>(payload: any): T {
  return (payload?.data ?? payload) as T;
}

function summarizePayload(payload: unknown): string {
  try {
    return JSON.stringify(payload).slice(0, 500);
  } catch {
    return String(payload);
  }
}

function normalizeNoteItem(item: AnyRecord): AnyRecord {
  return {
    note_id: item.id ?? item.noteId,
    xsec_token: item.xsecToken,
    type: item.noteCard?.type ?? item.type,
    title: item.noteCard?.displayTitle ?? item.displayTitle ?? "",
    liked_count:
      item.noteCard?.interactInfo?.likedCount ?? item.interactInfo?.likedCount ?? 0,
    cover: item.noteCard?.cover?.urlPre ?? item.cover?.urlPre ?? "",
    user_id: item.noteCard?.user?.userId ?? item.user?.userId ?? "",
    user_name: item.noteCard?.user?.nickname ?? item.user?.nickName ?? "",
    user_xsec_token: item.noteCard?.user?.xsecToken ?? "",
    raw: item
  };
}

export class XhsService {
  constructor(private readonly client: XhsApiClient) {}

  async getSelfInfo() {
    const [me, selfInfo] = await Promise.all([
      this.client.webRequest({ method: "GET", path: "/api/sns/web/v2/user/me" }),
      this.client.webRequest({
        method: "GET",
        path: "/api/sns/web/v1/user/selfinfo"
      })
    ]);
    return {
      me: dataOf(me),
      self_info: dataOf(selfInfo)
    };
  }

  async getHomefeedCategories() {
    const payload = await this.client.webRequest({
      method: "GET",
      path: "/api/sns/web/v1/homefeed/category"
    });
    return dataOf(payload);
  }

  async getHomefeed(category: string, count: number) {
    let cursorScore = "";
    let refreshType = 1;
    let noteIndex = 0;
    const items: AnyRecord[] = [];
    while (items.length < count) {
      const payload = await this.client.webRequest({
        method: "POST",
        path: "/api/sns/web/v1/homefeed",
        body: {
          cursor_score: cursorScore,
          num: 27,
          refresh_type: refreshType,
          note_index: noteIndex,
          unread_begin_note_id: "",
          unread_end_note_id: "",
          unread_note_count: 0,
          category,
          search_key: "",
          need_num: 12,
          image_formats: ["jpg", "webp", "avif"],
          need_filter_image: false
        }
      });
      const data = dataOf<{ items: AnyRecord[]; cursor_score: string }>(payload);
      items.push(...data.items);
      cursorScore = data.cursor_score ?? "";
      refreshType = 3;
      noteIndex += data.items.length;
      if (!data.items.length) {
        break;
      }
    }
    return items.slice(0, count).map(normalizeNoteItem);
  }

  async searchNotes(options: {
    keyword: string;
    count: number;
    sort: string;
    noteType: number;
  }) {
    const searchId = createSearchId();
    const items: AnyRecord[] = [];
    let page = 1;
    while (items.length < options.count) {
      const payload = await this.client.webRequest({
        method: "POST",
        path: "/api/sns/web/v1/search/notes",
        body: {
          keyword: options.keyword,
          page,
          page_size: 20,
          search_id: searchId,
          sort: options.sort,
          note_type: options.noteType,
          ext_flags: [],
          filters: [
            { tags: ["general"], type: "sort_type" },
            { tags: ["不限"], type: "filter_note_type" },
            { tags: ["不限"], type: "filter_note_time" },
            { tags: ["不限"], type: "filter_note_range" },
            { tags: ["不限"], type: "filter_pos_distance" }
          ],
          geo: "",
          image_formats: ["jpg", "webp", "avif"]
        }
      });
      const data = dataOf<{ items: AnyRecord[]; has_more?: boolean }>(payload);
      const noteItems = data.items.filter((item) => item.model_type === "note");
      items.push(...noteItems);
      if (!data.has_more || noteItems.length === 0) {
        break;
      }
      page += 1;
    }
    return items.slice(0, options.count).map(normalizeNoteItem);
  }

  async searchUsers(keyword: string, count: number) {
    const searchId = createSearchId();
    const users: AnyRecord[] = [];
    let page = 1;
    while (users.length < count) {
      const payload = await this.client.webRequest({
        method: "POST",
        path: "/api/sns/web/v1/search/usersearch",
        body: {
          search_user_request: {
            keyword,
            search_id: searchId,
            page,
            page_size: 20,
            biz_type: "web_search_user",
            request_id: `${Math.random().toString().slice(2, 11)}-${Date.now()}`
          }
        }
      });
      const data = dataOf<{ users: AnyRecord[]; has_more?: boolean }>(payload);
      users.push(...(data.users ?? []));
      if (!data.has_more || (data.users ?? []).length === 0) {
        break;
      }
      page += 1;
    }
    return users.slice(0, count);
  }

  async getUserInfo(userId: string) {
    const payload = await this.client.webRequest({
      method: "GET",
      path: `/api/sns/web/v1/user/otherinfo?target_user_id=${encodeURIComponent(
        userId
      )}`
    });
    return dataOf(payload);
  }

  async getNoteDetail(input: {
    noteId?: string;
    xsecToken?: string;
    xsecSource?: string;
    url?: string;
  }) {
    const parsed = input.url ? parseNoteUrl(input.url) : undefined;
    const noteId = input.noteId ?? parsed?.noteId;
    const xsecToken = input.xsecToken ?? parsed?.xsecToken;
    const xsecSource = input.xsecSource ?? parsed?.xsecSource ?? "pc_feed";
    if (!noteId || !xsecToken) {
      throw new Error("获取笔记详情需要 noteId + xsecToken，或直接传入完整 url");
    }
    const payload = await this.client.webRequest({
      method: "POST",
      path: "/api/sns/web/v1/feed",
      body: {
        source_note_id: noteId,
        image_formats: ["jpg", "webp", "avif"],
        extra: {
          need_body_topic: "1"
        },
        xsec_source: xsecSource,
        xsec_token: xsecToken
      }
    });
    const data = dataOf<{ items: AnyRecord[] }>(payload);
    const note = data.items[0];
    return {
      note_id: note.id,
      xsec_token: xsecToken,
      type: note.note_card?.type ?? note.noteCard?.type,
      title: note.note_card?.title ?? note.noteCard?.title ?? "",
      desc: note.note_card?.desc ?? note.noteCard?.desc ?? "",
      user: note.note_card?.user ?? note.noteCard?.user ?? {},
      counts:
        note.note_card?.interact_info ??
        note.noteCard?.interactInfo ?? {
          liked_count: 0,
          collected_count: 0,
          comment_count: 0,
          share_count: 0
        },
      image_urls:
        note.note_card?.image_list?.map((item: AnyRecord) => item.url_default) ??
        note.noteCard?.imageList?.map((item: AnyRecord) => item.urlDefault) ??
        [],
      video:
        note.noteCard?.video || note.note_card?.video
          ? this.pickVideo(
              note.noteCard?.video ?? note.note_card?.video,
              note.noteCard?.cover?.urlPre ?? note.note_card?.cover?.url_default
            )
          : null,
      raw: note
    };
  }

  private pickVideo(video: AnyRecord, cover?: string) {
    const stream = video?.media?.stream ?? {};
    let picked: AnyRecord | null = null;
    for (const value of Object.values(stream)) {
      if (Array.isArray(value) && value.length > 0) {
        picked = value[0] as AnyRecord;
        break;
      }
    }
    return {
      cover,
      duration: video?.capa?.duration ?? null,
      url: picked?.masterUrl ?? null
    };
  }

  async downloadNoteMedia(input: {
    noteId?: string;
    xsecToken?: string;
    xsecSource?: string;
    url?: string;
    dir?: string;
  }) {
    const detail = await this.getNoteDetail(input);
    const baseDir = input.dir ?? getAppPaths().downloadDir;
    const noteDir = path.join(baseDir, sanitizeFileName(detail.note_id));
    fs.mkdirSync(noteDir, { recursive: true });
    const files: string[] = [];
    let index = 1;
    for (const imageUrl of detail.image_urls) {
      const filePath = path.join(noteDir, `${detail.note_id}_${index}.jpg`);
      files.push(await this.downloadBinary(imageUrl, filePath));
      index += 1;
    }
    if (detail.video?.url) {
      const videoPath = path.join(noteDir, `${detail.note_id}.mp4`);
      files.push(await this.downloadBinary(detail.video.url, videoPath));
    }
    return {
      note_id: detail.note_id,
      dir: noteDir,
      files,
      summary: {
        images: detail.image_urls.length,
        has_video: Boolean(detail.video?.url)
      }
    };
  }

  private async downloadBinary(url: string, filePath: string) {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`下载媒体失败: ${response.status} ${response.statusText}`);
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    fs.writeFileSync(filePath, buffer);
    return filePath;
  }

  async getNoteComments(input: {
    noteId?: string;
    xsecToken?: string;
    url?: string;
    count: number;
  }) {
    const parsed = input.url ? parseNoteUrl(input.url) : undefined;
    const noteId = input.noteId ?? parsed?.noteId;
    const xsecToken = input.xsecToken ?? parsed?.xsecToken;
    if (!noteId || !xsecToken) {
      throw new Error("获取评论需要 noteId + xsecToken，或直接传入完整 url");
    }
    const comments: AnyRecord[] = [];
    let cursor = "";
    while (input.count === -1 || comments.length < input.count) {
      const payload = await this.client.webRequest({
        method: "GET",
        path:
          `/api/sns/web/v2/comment/page?note_id=${encodeURIComponent(noteId)}` +
          `&cursor=${encodeURIComponent(cursor)}` +
          "&top_comment_id=" +
          "&image_formats=jpg,webp,avif" +
          `&xsec_token=${encodeURIComponent(xsecToken)}`
      });
      const data = dataOf<{ comments: AnyRecord[]; cursor: string; has_more: boolean }>(
        payload
      );
      comments.push(...(data.comments ?? []));
      if (!data.has_more || (data.comments ?? []).length === 0) {
        break;
      }
      cursor = data.cursor ?? "";
    }
    return {
      note_id: noteId,
      count: input.count,
      comments:
        input.count === -1 ? comments : comments.slice(0, input.count)
    };
  }

  async listUserPosts(input: {
    userId?: string;
    xsecToken?: string;
    xsecSource?: string;
    url?: string;
    count: number;
  }) {
    const parsed = input.url ? parseUserUrl(input.url) : undefined;
    return this.collectUserNotes({
      apiPath: "/api/sns/web/v1/user_posted",
      userId: input.userId ?? parsed?.userId,
      xsecToken: input.xsecToken ?? parsed?.xsecToken ?? "",
      xsecSource: input.xsecSource ?? parsed?.xsecSource ?? "pc_feed",
      count: input.count
    });
  }

  async listUserLikes(input: {
    userId?: string;
    xsecToken?: string;
    xsecSource?: string;
    url?: string;
    count: number;
  }) {
    const parsed = input.url ? parseUserUrl(input.url) : undefined;
    return this.collectUserNotes({
      apiPath: "/api/sns/web/v1/note/like/page",
      userId: input.userId ?? parsed?.userId,
      xsecToken: input.xsecToken ?? parsed?.xsecToken ?? "",
      xsecSource: input.xsecSource ?? parsed?.xsecSource ?? "pc_feed",
      count: input.count
    });
  }

  async listUserCollects(input: {
    userId?: string;
    xsecToken?: string;
    xsecSource?: string;
    url?: string;
    count: number;
  }) {
    const parsed = input.url ? parseUserUrl(input.url) : undefined;
    return this.collectUserNotes({
      apiPath: "/api/sns/web/v2/note/collect/page",
      userId: input.userId ?? parsed?.userId,
      xsecToken: input.xsecToken ?? parsed?.xsecToken ?? "",
      xsecSource: input.xsecSource ?? parsed?.xsecSource ?? "pc_feed",
      count: input.count
    });
  }

  private async collectUserNotes(input: {
    apiPath: string;
    userId?: string;
    xsecToken: string;
    xsecSource: string;
    count: number;
  }) {
    if (!input.userId) {
      throw new Error("缺少 userId");
    }
    const notes: AnyRecord[] = [];
    let cursor = "";
    while (input.count === -1 || notes.length < input.count) {
      const payload = await this.client.webRequest({
        method: "GET",
        path:
          `${input.apiPath}?num=30&cursor=${encodeURIComponent(cursor)}` +
          `&user_id=${encodeURIComponent(input.userId)}` +
          "&image_formats=jpg,webp,avif" +
          `&xsec_token=${encodeURIComponent(input.xsecToken)}` +
          `&xsec_source=${encodeURIComponent(input.xsecSource)}`
      });
      const data = dataOf<{
        notes?: AnyRecord[];
        has_more?: boolean;
        hasMore?: boolean;
        cursor?: string | number;
      } | null>(payload);
      if (!data || typeof data !== "object") {
        throw new Error(
          `用户笔记接口返回异常结构: ${summarizePayload(payload)}`
        );
      }
      const pageNotes = Array.isArray(data.notes) ? data.notes : [];
      notes.push(...pageNotes);
      const hasMore = data.has_more ?? data.hasMore ?? false;
      if (!hasMore || pageNotes.length === 0) {
        break;
      }
      cursor = String(data.cursor ?? "");
    }
    return {
      user_id: input.userId,
      notes:
        input.count === -1
          ? notes.map(normalizeNoteItem)
          : notes.slice(0, input.count).map(normalizeNoteItem)
    };
  }

  async likeNote(noteId: string, enabled: boolean) {
    await this.client.webRequest({
      method: "POST",
      path: enabled ? "/api/sns/web/v1/note/like" : "/api/sns/web/v1/note/dislike",
      body: enabled ? { note_oid: noteId } : { note_oid: noteId }
    });
    return { note_id: noteId, like: enabled };
  }

  async collectNote(noteId: string, enabled: boolean) {
    await this.client.webRequest({
      method: "POST",
      path: enabled
        ? "/api/sns/web/v1/note/collect"
        : "/api/sns/web/v1/note/uncollect",
      body: enabled ? { note_id: noteId } : { note_ids: noteId }
    });
    return { note_id: noteId, collect: enabled };
  }

  async commentNote(noteId: string, content: string) {
    const payload = await this.client.webRequest({
      method: "POST",
      path: "/api/sns/web/v1/comment/post",
      body: {
        at_users: [],
        content,
        note_id: noteId
      }
    });
    return {
      note_id: noteId,
      content,
      result: dataOf(payload)
    };
  }

  async followUser(targetUserId: string, enabled: boolean) {
    const payload = await this.client.webRequest({
      method: "POST",
      path: enabled
        ? "/api/sns/web/v1/user/follow"
        : "/api/sns/web/v1/user/unfollow",
      body: {
        target_user_id: targetUserId
      }
    });
    return {
      user_id: targetUserId,
      follow: enabled,
      result: dataOf(payload)
    };
  }

  async getNotifications(kind: "likes" | "mentions" | "connections", count: number, cursor = "") {
    const pathByKind = {
      likes: `/api/sns/web/v1/you/likes?num=${count}&cursor=${encodeURIComponent(cursor)}`,
      mentions: `/api/sns/web/v1/you/mentions?num=${count}&cursor=${encodeURIComponent(
        cursor
      )}`,
      connections: `/api/sns/web/v1/you/connections?num=${count}&cursor=${encodeURIComponent(
        cursor
      )}`
    };
    const payload = await this.client.webRequest({
      method: "GET",
      path: pathByKind[kind]
    });
    return dataOf(payload);
  }

  async creatorPublished(page?: number) {
    const params = new URLSearchParams({ tab: "0" });
    if (typeof page === "number") {
      params.set("page", String(page));
    }
    const payload = await this.client.creatorRequest({
      method: "GET",
      path: `/web_api/sns/v5/creator/note/user/posted?${params.toString()}`
    });
    return dataOf(payload);
  }

  async raw(scope: "web" | "creator", method: "GET" | "POST", path: string, body?: unknown) {
    if (scope === "creator") {
      return this.client.creatorRequest({ method, path, body });
    }
    return this.client.webRequest({ method, path, body });
  }
}
