import { toolList } from "../../server/tool-list";
import { behaviour, inputs, outputs } from "./fields";

const site = "https://twiggy-genie-ten-lyart.vercel.app";

export async function llms() {
  const tools = await toolList();
  return `# Twiggy MCP server

> Order food from Twiggy, a simulated food delivery app in six Indian cities, through eight MCP tools. No real food or money is involved.

## Connect

- Endpoint: ${site}/mcp
- Transport: Streamable HTTP, stateless. Send POST requests. There is no separate SSE endpoint.
- Authentication: send "Authorization: Bearer <token>" with every request. OAuth is not supported.
- Get a token: sign in at ${site}, open your profile, then Personal MCP token. It is shown once. An account has one token, so a new one replaces the old one.
- Limit: 240 requests a minute for each account.
- Works with clients that can send a bearer token, such as Claude, Claude Code and Cursor. ChatGPT is not supported.

## Order safely

1. Send new diet, allergy, price or time rules in "restrictions" as soon as the user states them. Diets and allergies can be added here but only removed by the user in Twiggy.
2. Find dishes with search_restaurants or get_menu. Suggest only dishes with allowed true.
3. Set exact quantities with add_to_cart. A cart holds one restaurant.
4. Call view_cart, then preview_order with its revision. Show the user every item, the total in INR, the delivery time, the address and all warnings.
5. Ask the user to approve the confirmation ID in Twiggy. Never approve for them.
6. Call place_order only after they say it is approved. Above INR 2000 it returns confirm_again with a new ID, which needs a second approval.
7. A confirmation ID lasts 10 minutes, works once and stops working if the cart, rules or menu change.
8. Orders can be cancelled only in the first 45 seconds.

Results are in structuredContent.result. A refusal has a "reason" code and a "message" to show the user.

## Tools

${tools.map((tool) => `### ${tool.name}

${tool.description}

Behaviour: ${behaviour(tool).join(", ")}.

Input:
${inputs(tool).map((field) => `- ${field.name} (${field.type}${field.required ? ", required" : ""})${field.about && ": " + field.about}`).join("\n")}

Returns: ${outputs(tool).join(", ")}`).join("\n\n")}

## Guides

- [Overview](${site}/docs/mcp)
- [Connect your assistant](${site}/docs/mcp/connect)
- [Account and approval](${site}/docs/mcp/account)
- [Example prompts](${site}/docs/mcp/prompts)
- [Tools reference](${site}/docs/mcp/tools)
- [Fix a problem](${site}/docs/mcp/help)
`;
}
