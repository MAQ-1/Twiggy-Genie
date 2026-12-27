import { toolList } from "../../server/tool-list";
import { behaviour, inputs, outputs } from "./fields";

// Fills a tool's section from the schema the MCP server sends to clients.
export async function Tool({ name }: { name: string }) {
  const tool = (await toolList()).find((entry) => entry.name === name);
  if (!tool) throw Error("Unknown tool " + name);
  return (
    <>
      <div className="badges">{behaviour(tool).map((label) => <span key={label}>{label}</span>)}</div>
      <div className="fields">
        <table>
          <thead><tr><th>Input</th><th>Type</th><th>What it does</th></tr></thead>
          <tbody>
            {inputs(tool).map((field) => (
              <tr key={field.name}>
                <td><code>{field.name}</code>{field.required && <><br /><small>required</small></>}</td>
                <td><code>{field.type}</code></td>
                <td>{field.about}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        <strong>Returns:</strong>{" "}
        {outputs(tool).map((field, index) => <span key={field}>{index > 0 && ", "}<code>{field}</code></span>)}
      </p>
    </>
  );
}
