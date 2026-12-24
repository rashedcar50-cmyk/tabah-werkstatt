import { gate } from "../_shared/ocr-gate.ts";
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};


Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const OPENAI_API_KEY = Deno.env.get("OPENAI_API_KEY");

    if (!OPENAI_API_KEY) {
      throw new Error("OPENAI_API_KEY is missing");
    }

    const body = await req.json();

    const blocked = await gate(req, body, corsHeaders);
    if (blocked) return blocked;

    const image = body.image;

    const prompt = `
اقرأ صورة فاتورة شراء بدقة.
أرجع JSON فقط بهذه الحقول:

supplier_name
invoice_number
purchase_date
subtotal
tax_amount
total_amount
payment_status
notes

القواعد:
- purchase_date بصيغة YYYY-MM-DD إن أمكن.
- المبالغ أرقام فقط بدون رمز العملة.
- supplier_name هو اسم المورد.
- invoice_number هو رقم الفاتورة.
- payment_status إذا ظهر أنها مدفوعة أرجع paid، وإذا غير واضح أرجع pending.
- notes ضع وصفاً مختصراً للفاتورة.
- إذا لم تجد قيمة واضحة أرجعها كسلسلة فارغة.
`;

    const aiResponse = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${OPENAI_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-5.6",
        input: [
          {
            role: "user",
            content: [
              {
                type: "input_text",
                text: prompt,
              },
              {
                type: "input_image",
                image_url: image,
                detail: "auto",
              },
            ],
          },
        ],
        text: {
          format: {
            type: "json_schema",
            name: "purchase_document",
            strict: true,
            schema: {
              type: "object",
              properties: {
              supplier_name: { type: "string" },
              invoice_number: { type: "string" },
              purchase_date: { type: "string" },
              subtotal: { type: "string" },
              tax_amount: { type: "string" },
              total_amount: { type: "string" },
              payment_status: { type: "string" },
              notes: { type: "string" },
              },
              required: [
            "supplier_name",
            "invoice_number",
            "purchase_date",
            "subtotal",
            "tax_amount",
            "total_amount",
            "payment_status",
            "notes",
              ],
              additionalProperties: false,
            },
          },
        },
      }),
    });

    const data = await aiResponse.json();

    if (!aiResponse.ok) {
      console.error(data);
      throw new Error(data?.error?.message || "OpenAI request failed");
    }

    const text =
      data.output_text ||
      data.output
        ?.flatMap(item => item.content || [])
        .find(item => item.type === "output_text")
        ?.text ||
      "";

    if (!text) {
      console.error("OpenAI response:", data);
      throw new Error("OpenAI returned no text");
    }

    const parsed = JSON.parse(text);

    return new Response(JSON.stringify(parsed), {
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json",
      },
    });
  } catch (e) {
    console.error(e);

    return new Response(
      JSON.stringify({ error: e.message || "Unknown error" }),
      {
        status: 500,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json",
        },
      }
    );
  }
});
