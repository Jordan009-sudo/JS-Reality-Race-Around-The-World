import { createClient } from "https://esm.sh/@supabase/supabase-js@2"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}

Deno.serve(async (req) => {
  const respond = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    })

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders })
  }

  if (req.method !== "POST") {
    return respond({ error: "Method not allowed." }, 405)
  }

  try {
    const authHeader = req.headers.get("Authorization")

    if (!authHeader) {
      return respond({ error: "You must be signed in." }, 401)
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!

    const token = authHeader.replace("Bearer ", "")
    const authClient = createClient(supabaseUrl, anonKey)

    const { data: userData, error: userError } =
      await authClient.auth.getUser(token)

    if (userError || !userData.user) {
      return respond({ error: "Invalid login session." }, 401)
    }

    const admin = createClient(supabaseUrl, serviceKey)

    const { data: productionUser, error: productionError } =
      await admin
        .from("race_production_users")
        .select("role")
        .eq("user_id", userData.user.id)
        .maybeSingle()

    if (productionError || productionUser?.role !== "production") {
      return respond({ error: "Production access required." }, 403)
    }

    const { team_id, player_slot, username, password } = await req.json()

    const teamId = Number(team_id)
    const playerSlot = Number(player_slot)
    const cleanUsername = String(username || "").trim().toLowerCase()

    if (
      !Number.isInteger(teamId) ||
      teamId < 1 ||
      teamId > 5 ||
      ![1, 2].includes(playerSlot)
    ) {
      return respond({ error: "Invalid team or contestant position." }, 400)
    }

    if (!/^[a-z0-9_]{3,20}$/.test(cleanUsername)) {
      return respond({
        error: "Username must be 3–20 characters and use only letters, numbers or underscores.",
      }, 400)
    }

    if (typeof password !== "string" || password.length < 8) {
      return respond({
        error: "Password must be at least 8 characters.",
      }, 400)
    }

    const { data: slot, error: slotError } = await admin
      .from("race_team_members")
      .select("id, display_name, user_id")
      .eq("team_id", teamId)
      .eq("player_slot", playerSlot)
      .maybeSingle()

    if (slotError || !slot) {
      return respond({ error: "Contestant position not found." }, 404)
    }

    if (slot.user_id) {
      return respond({
        error: "This contestant position already has an account.",
      }, 409)
    }

    // Supabase uses this private identifier behind the scenes.
    // Contestants only need their username and password.
    const internalEmail = `${cleanUsername}@contestants.jsreality.invalid`

    const { data: created, error: createError } =
      await admin.auth.admin.createUser({
        email: internalEmail,
        password,
        email_confirm: true,
        user_metadata: {
          username: cleanUsername,
          display_name: slot.display_name || "",
          account_type: "contestant",
        },
      })

    if (createError || !created.user) {
      return respond({
        error: createError?.message || "Could not create contestant account.",
      }, 400)
    }

    const { data: updatedSlot, error: updateError } = await admin
      .from("race_team_members")
      .update({
        user_id: created.user.id,
        updated_at: new Date().toISOString(),
      })
      .eq("id", slot.id)
      .is("user_id", null)
      .select("id")
      .maybeSingle()

    if (updateError || !updatedSlot) {
      await admin.auth.admin.deleteUser(created.user.id)

      return respond({
        error: "Account could not be assigned. The new login was removed.",
      }, 500)
    }

    return respond({
      success: true,
      message: `Contestant account created successfully. Username: ${cleanUsername}`,
      username: cleanUsername,
      team_id: teamId,
      player_slot: playerSlot,
    })
  } catch (error) {
    console.error(error)
    return respond({ error: "An unexpected server error occurred." }, 500)
  }
})