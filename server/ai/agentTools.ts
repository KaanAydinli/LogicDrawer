/**
 * Tools the circuit assistant can call. They run in the browser (src/ai/tools), which owns the
 * canvas; the server only declares them to Claude. Keep names in sync with AIAgent.runTool.
 */
import type Anthropic from "@anthropic-ai/sdk";

export const AGENT_TOOLS: Anthropic.Tool[] = [
  {
    name: "import_verilog_circuit",
    description:
      "Generate and import a circuit from a text description. Use this when the user wants to create a new circuit (e.g., 'create a full adder', 'draw a counter').",
    input_schema: {
      type: "object",
      properties: {
        description: {
          type: "string",
          description: "The description of the circuit to create.",
        },
        verilogCode: {
          type: "string",
          description:
            "Optional. The generated Verilog code for the circuit. If provided, the tool will import this code directly.",
        },
      },
      required: ["description"],
    },
  },
  {
    name: "detect_circuit_from_image",
    description:
      "Detect and reconstruct a logic circuit from the uploaded image. Use this when the user provides an image of a circuit schematic and asks to digitize, draw, or recognize it.",
    input_schema: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "analyze_image_content",
    description:
      "Analyze or describe the uploaded image without creating a circuit. Use this for general questions about the image content, asking what it is, etc.",
    input_schema: {
      type: "object",
      properties: {
        question: {
          type: "string",
          description: "The user's question about the image.",
        },
      },
      required: ["question"],
    },
  },
  {
    name: "extract_truth_table",
    description:
      "Extract a truth table from the uploaded image. Use this when the user provides an image containing a truth table.",
    input_schema: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "extract_kmap",
    description:
      "Extract a Karnaugh map (K-Map) from the uploaded image. Use this when the user provides an image of a K-Map.",
    input_schema: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "add_components",
    description:
      "Add multiple components to the circuit board at specific positions. IMPORTANT: If the user request implies inputs or outputs (e.g., 'connect to XOR', 'truth table'), you MUST also add the necessary input components (toggles, buttons, clocks) and output components (LEDs, lamps, hex displays) in this same call. Do not wait for a second prompt. Returns a list of added component IDs.",
    input_schema: {
      type: "object",
      properties: {
        components: {
          type: "array",
          description: "List of components to add.",
          items: {
            type: "object",
            properties: {
              type: {
                type: "string",
                enum: [
                  "and",
                  "or",
                  "not",
                  "nand",
                  "nor",
                  "xor",
                  "xnor",
                  "toggle",
                  "button",
                  "clock",
                  "constant0",
                  "constant1",
                  "light-bulb",
                  "led",
                  "hex",
                  "smartdisplay",
                  "multibit",
                  "buffer",
                  "decoder",
                  "mux2",
                  "mux4",
                  "dlatch",
                  "dflipflop",
                  "halfadder",
                  "fulladder",
                  "halfsubtractor",
                  "fullsubtractor",
                  "text",
                  "state",
                ],
                description:
                  "The type of component to add. Must be one of the allowed values. The gaps on positions at least be 64",
              },
              position: {
                type: "object",
                properties: {
                  x: {
                    type: "integer",
                  },
                  y: {
                    type: "integer",
                  },
                },
                required: ["x", "y"],
              },
              text: {
                type: "string",
                description:
                  "Optional text value for text components (type='text'). Example: 'A', 'CLK', 'SUM'.",
              },
            },
            required: ["type", "position"],
          },
        },
      },
      required: ["components"],
    },
  },
  {
    name: "remove_components",
    description:
      "Remove one or more components by their IDs. Use get_circuit_summary first to get valid IDs.",
    input_schema: {
      type: "object",
      properties: {
        componentIds: {
          type: "array",
          description: "List of component IDs to remove.",
          items: {
            type: "string",
          },
        },
      },
      required: ["componentIds"],
    },
  },
  {
    name: "move_components",
    description:
      "Move one or more components to new positions by ID. Use get_circuit_summary first to get valid IDs and current positions.",
    input_schema: {
      type: "object",
      properties: {
        moves: {
          type: "array",
          description: "List of move operations.",
          items: {
            type: "object",
            properties: {
              componentId: {
                type: "string",
                description: "ID of the component to move.",
              },
              position: {
                type: "object",
                properties: {
                  x: {
                    type: "integer",
                  },
                  y: {
                    type: "integer",
                  },
                },
                required: ["x", "y"],
              },
            },
            required: ["componentId", "position"],
          },
        },
      },
      required: ["moves"],
    },
  },
  {
    name: "clear_circuit",
    description: "Clear all components and wires from the current circuit board.",
    input_schema: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "connect_components",
    description:
      "Connect multiple pairs of components. Finds available ports automatically if indices are not provided. You can check the available ports and their indices using the get_circuit_summary tool. For example, for a D Flip-Flop, index 0 is typically D and index 1 is CLK. Preferred pipeline: add_components -> edit_component_state -> connect_components. If components use mismatched bit widths (for example 1-bit output to 4-bit input), call edit_component_state first to align widths before connecting.",
    input_schema: {
      type: "object",
      properties: {
        connections: {
          type: "array",
          description: "List of connections to make.",
          items: {
            type: "object",
            properties: {
              sourceId: {
                type: "string",
                description: "ID of the source component.",
              },
              targetId: {
                type: "string",
                description: "ID of the target component.",
              },
              sourcePortIndex: {
                type: "integer",
                description:
                  "Optional. The index of the output port on the source component. If omitted, finds the first available port.",
              },
              targetPortIndex: {
                type: "integer",
                description:
                  "Optional. The index of the input port on the target component (e.g. 1 for CLK on a D Flip-Flop). If omitted, finds the first available port.",
              },
            },
            required: ["sourceId", "targetId"],
          },
        },
      },
      required: ["connections"],
    },
  },
  {
    name: "remove_connections",
    description:
      "Remove existing wire connections between component pairs. Use sourceId and targetId, and optionally sourcePortIndex/targetPortIndex for precise removal.",
    input_schema: {
      type: "object",
      properties: {
        connections: {
          type: "array",
          description: "List of connections to remove.",
          items: {
            type: "object",
            properties: {
              sourceId: {
                type: "string",
                description: "ID of the source component.",
              },
              targetId: {
                type: "string",
                description: "ID of the target component.",
              },
              sourcePortIndex: {
                type: "integer",
                description: "Optional. Output port index on source to remove a specific wire.",
              },
              targetPortIndex: {
                type: "integer",
                description: "Optional. Input port index on target to remove a specific wire.",
              },
            },
            required: ["sourceId", "targetId"],
          },
        },
      },
      required: ["connections"],
    },
  },
  {
    name: "get_circuit_summary",
    description:
      "Get a summary of the current circuit board state, including component IDs, types, and positions. Useful for knowing what IDs to use for connections.",
    input_schema: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "edit_component_state",
    description:
      "Edit state values of existing components by ID. Partial updates are supported: send only the field(s) you want to change (for example only defaultBitWidth).",
    input_schema: {
      type: "object",
      properties: {
        edits: {
          type: "array",
          description:
            "List of state edits to apply. Each item targets one component and applies only provided state fields.",
          items: {
            type: "object",
            properties: {
              componentId: {
                type: "string",
                description: "ID of the component to edit.",
              },
              state: {
                type: "object",
                description:
                  "Partial state payload. All properties are optional: include only fields you want to change, and include at least one property. Use defaultBitWidth for width updates. For backward compatibility, legacy calls that send bitWidth are automatically normalized at runtime, even though bitWidth is not listed in this schema.",
                properties: {
                  position: {
                    type: "object",
                    properties: {
                      x: {
                        type: "integer",
                      },
                      y: {
                        type: "integer",
                      },
                    },
                  },
                  selected: {
                    type: "boolean",
                  },
                  defaultBitWidth: {
                    type: "integer",
                  },
                  isMultiBit: {
                    type: "boolean",
                  },
                  rotation: {
                    type: "integer",
                  },
                  inputs: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        value: {
                          type: "boolean",
                        },
                        bitWidth: {
                          type: "integer",
                        },
                      },
                    },
                  },
                  outputs: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        value: {
                          type: "boolean",
                        },
                        bitWidth: {
                          type: "integer",
                        },
                      },
                    },
                  },
                  on: {
                    type: "boolean",
                  },
                  interval: {
                    type: "integer",
                  },
                  bits: {
                    type: "array",
                    items: {
                      type: "boolean",
                    },
                  },
                  displayMode: {
                    type: "string",
                    enum: ["auto", "binary", "decimal", "hex"],
                  },
                  value: {
                    type: "integer",
                  },
                  qValue: {
                    type: "array",
                    items: {
                      type: "boolean",
                    },
                  },
                  lastClk: {
                    type: "boolean",
                  },
                  text: {
                    type: "string",
                  },
                  fontSize: {
                    type: "integer",
                  },
                  fontFamily: {
                    type: "string",
                  },
                  color: {
                    type: "string",
                  },
                  relativeOffset: {
                    type: "object",
                    properties: {
                      x: {
                        type: "integer",
                      },
                      y: {
                        type: "integer",
                      },
                    },
                  },
                  attachedToId: {
                    type: "string",
                    description:
                      "For text components: component ID to attach to, or null to detach.",
                  },
                },
              },
            },
            required: ["componentId", "state"],
          },
        },
      },
      required: ["edits"],
    },
  },
];

export const AGENT_TOOL_NAMES = new Set(AGENT_TOOLS.map(tool => tool.name));
