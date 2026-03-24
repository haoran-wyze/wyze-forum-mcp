#!/usr/bin/env node
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";

const BASE = "https://forums.wyze.com";

type LatestResponse = {
  topic_list?: {
    topics?: Array<{
      id: number;
      title: string;
      slug: string;
      posts_count: number;
      reply_count: number;
      views: number;
      like_count: number;
      created_at: string;
      last_posted_at: string;
      excerpt?: string;
      tags?: Array<{ name: string }>;
      last_poster_username?: string;
      category_id?: number;
      pinned?: boolean;
    }>;
    per_page?: number;
    more_topics_url?: string;
  };
  users?: Array<{ id: number; username: string }>;
};

type TopicResponse = {
  id: number;
  title: string;
  slug: string;
  posts_count: number;
  post_stream?: {
    posts?: Array<{
      id: number;
      username: string;
      name: string;
      cooked: string;
      created_at: string;
      post_number: number;
    }>;
  };
  details?: { can_reply?: boolean };
};

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`Forum request failed: ${res.status} ${res.statusText}`);
  return res.json() as Promise<T>;
}

function extractTopicIdFromUrl(url: string): number | null {
  try {
    const u = new URL(url);
    // Discourse topic URLs: /t/slug/<id> or /t/<id>
    const segments = u.pathname.split("/").filter(Boolean);
    const candidate = segments[segments.length - 1];
    const id = Number(candidate);
    if (Number.isInteger(id) && id > 0) return id;
    // Fallback: find last numeric segment anywhere
    for (let i = segments.length - 1; i >= 0; i--) {
      const n = Number(segments[i]);
      if (Number.isInteger(n) && n > 0) return n;
    }
    return null;
  } catch {
    return null;
  }
}

const server = new Server(
  {
    name: "wyze-forum-mcp",
    version: "1.0.0",
  },
  { capabilities: { tools: {} } }
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: "browse_wyze_forum_latest",
      description: "Browse latest topics from Wyze Forum (forums.wyze.com/latest). Returns title, replies, views, excerpt, tags, and link for each topic.",
      inputSchema: {
        type: "object",
        properties: {
          page: {
            type: "number",
            description: "Page number (1-based). Default 1.",
            default: 1,
          },
          limit: {
            type: "number",
            description: "Max number of topics to return (API returns ~30 per page).",
            default: 30,
          },
        },
      },
    },
    {
      name: "get_wyze_forum_topic",
      description: "Get a single Wyze Forum topic with its posts (replies). Use topic id from browse_wyze_forum_latest.",
      inputSchema: {
        type: "object",
        properties: {
          topic_id: {
            type: "number",
            description: "Topic ID (e.g. 341538).",
          },
        },
        required: ["topic_id"],
      },
    },
    {
      name: "get_post_details",
      description:
        "Get Wyze Forum topic details and posts from either a topic URL or topic_id. API-compatible with reddit get_post_details semantics.",
      inputSchema: {
        type: "object",
        properties: {
          url: {
            type: "string",
            description: "Full Wyze Forum topic URL (e.g. https://forums.wyze.com/t/slug/341538).",
          },
          topic_id: {
            type: "number",
            description: "Topic ID (e.g. 341538). Used if provided; otherwise derived from url.",
          },
        },
      },
    },
  ],
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;
  const raw = args as Record<string, unknown>;

  try {
    if (name === "browse_wyze_forum_latest") {
      const page = Math.max(1, (raw?.page as number) ?? 1);
      const limit = Math.min(50, Math.max(1, (raw?.limit as number) ?? 30));
      const url = `${BASE}/latest.json?page=${page}`;
      const data = await fetchJson<LatestResponse>(url);
      const topics = data.topic_list?.topics ?? [];
      const slice = topics.slice(0, limit);
      const list = slice.map((t) => ({
        id: t.id,
        title: t.title,
        slug: t.slug,
        url: `${BASE}/t/${t.slug}/${t.id}`,
        posts_count: t.posts_count,
        reply_count: t.reply_count,
        views: t.views,
        like_count: t.like_count,
        created_at: t.created_at,
        last_posted_at: t.last_posted_at,
        last_poster: t.last_poster_username,
        excerpt: t.excerpt ?? null,
        tags: (t.tags ?? []).map((x) => x.name),
        pinned: t.pinned ?? false,
      }));
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ topics: list, total_on_page: topics.length }, null, 2),
          },
        ],
      };
    }

    if (name === "get_wyze_forum_topic" || name === "get_post_details") {
      let topicId: number | null = null;

      if (typeof raw?.topic_id === "number") {
        topicId = raw.topic_id as number;
      } else if (typeof raw?.url === "string") {
        topicId = extractTopicIdFromUrl(raw.url as string);
      }

      if (topicId == null || !Number.isInteger(topicId) || topicId <= 0) {
        return {
          content: [
            {
              type: "text",
              text: "Error: topic_id (number) or a valid Wyze Forum topic URL is required.",
            },
          ],
          isError: true,
        };
      }
      const url = `${BASE}/t/${topicId}.json`;
      const data = await fetchJson<TopicResponse>(url);
      const posts = (data.post_stream?.posts ?? []).map((p) => ({
        post_number: p.post_number,
        username: p.username,
        created_at: p.created_at,
        cooked: p.cooked.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 2000),
      }));
      const summary = {
        id: data.id,
        title: data.title,
        slug: data.slug,
        url: `${BASE}/t/${data.slug}/${data.id}`,
        posts_count: data.posts_count,
        posts: posts,
      };
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(summary, null, 2),
          },
        ],
      };
    }

    return {
      content: [{ type: "text", text: `Unknown tool: ${name}` }],
      isError: true,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      content: [{ type: "text", text: `Error: ${message}` }],
      isError: true,
    };
  }
});

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
