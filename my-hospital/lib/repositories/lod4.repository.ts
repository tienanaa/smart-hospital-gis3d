import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseClient } from "@/lib/db/supabase";

export type UdmDoor = {
  doorid: string;
  solidid: string;
  nodeid: string | null;
  x: number;
  y: number;
  z: number;
  angle: number;
  width: number;
  height: number;
};

export type StairDirection = "x+" | "x-" | "y+" | "y-";

export type UdmStair = {
  stairid: string;
  from_solidid: string;
  to_solidid: string;
  arcid: string | null;
  step_count: number;
  direction: StairDirection;
};

export type UdmBench = {
  benchid: string;
  solidid: string | null;
  floor_level: number;
  x: number;
  y: number;
  z: number;
  angle: number;
  length: number;
  depth: number;
  compact: boolean;
};

type Table<Row extends Record<string, unknown>> = {
  Row: Row;
  Insert: Partial<Row>;
  Update: Partial<Row>;
  Relationships: [];
};

type Lod4Database = {
  public: {
    Tables: {
      udm_door: Table<UdmDoor>;
      udm_stair: Table<UdmStair>;
      udm_bench: Table<UdmBench>;
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

function getLod4Client(): SupabaseClient<Lod4Database> {
  return getSupabaseClient() as unknown as SupabaseClient<Lod4Database>;
}

// Lấy danh sách cửa từ bảng udm_door.
export async function getDoors(): Promise<UdmDoor[]> {
  const { data, error } = await getLod4Client()
    .from("udm_door")
    .select("*")
    .order("doorid");
  if (error) throw error;
  return data ?? [];
}

// Lấy danh sách cầu thang nối tầng từ bảng udm_stair.
export async function getStairs(): Promise<UdmStair[]> {
  const { data, error } = await getLod4Client()
    .from("udm_stair")
    .select("*")
    .order("stairid");
  if (error) throw error;
  return data ?? [];
}

// Lấy danh sách ghế chờ hành lang từ bảng udm_bench.
export async function getBenches(): Promise<UdmBench[]> {
  const { data, error } = await getLod4Client()
    .from("udm_bench")
    .select("*")
    .order("benchid");
  if (error) {
    if (error.code === "PGRST205" || error.code === "42P01") {
      return [];
    }
    throw error;
  }
  return data ?? [];
}
