
import torch
from transformers import AutoTokenizer, AutoModelForCausalLM

model_name = "Qwen/Qwen2.5-0.5B-Instruct"

print("Intel Arc available:", torch.xpu.is_available())

if not torch.xpu.is_available():
    raise RuntimeError("Intel Arc GPU is not available.")

print("Loading tokenizer...")
tokenizer = AutoTokenizer.from_pretrained(model_name)

print("Loading Qwen2.5...")
model = AutoModelForCausalLM.from_pretrained(
    model_name,
    dtype=torch.float32
)

model = model.to("xpu")
model.eval()

messages = [
    {
        "role": "user",
        "content": "Explain sales forecasting in one simple sentence."
    }
]

# Convert the conversation into token IDs
inputs = tokenizer.apply_chat_template(
    messages,
    tokenize=True,
    add_generation_prompt=True,
    return_tensors="pt"
)

# Handle either a tensor or a BatchEncoding object
if hasattr(inputs, "input_ids"):
    inputs = inputs.input_ids

inputs = inputs.to("xpu")

print("Input device:", inputs.device)
print("Generating answer on Intel Arc GPU...")

with torch.no_grad():
    outputs = model.generate(
        input_ids=inputs,
        max_new_tokens=60,
        do_sample=False
    )

answer = tokenizer.decode(
    outputs[0][inputs.shape[-1]:].to("cpu"),
    skip_special_tokens=True
)

print("\nQwen2.5 answer:")
print(answer)
print("\nGPU test completed!")
