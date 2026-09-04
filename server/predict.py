import json
import os
import sys
import random

# ✅ COMMENTED OUT - NO PYTHON DEPENDENCIES!
# import torch
# import torchvision.models as models
# import torchvision.transforms as transforms
# import torchvision.transforms.functional as F_pil
# from PIL import Image

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))

# ✅ CLASS LABELS (keep same)
labels = ["Normal", "acne", "bullous", "chickenpox", "dermatitis",
          "eczema", "hives", "measles", "monkeypox", "psoriasis"]


# ✅ MOCK PREDICTION FUNCTION (NO PYTORCH!)
def predict(image_path):
    try:
        # Check if file exists
        if not os.path.exists(image_path):
            return {"error": "Image file not found"}
        
        # ✅ MOCK PREDICTION - Random disease
        random.seed(hash(image_path) % 2**32)
        
        predicted_idx = random.randint(0, len(labels) - 1)
        predicted_label = labels[predicted_idx]
        
        # Generate random probabilities
        probs = [random.random() for _ in range(len(labels))]
        total = sum(probs)
        probs = [p / total for p in probs]
        
        # Top 3 predictions
        top_idx = sorted(range(len(probs)), key=lambda i: probs[i], reverse=True)[:3]
        top3 = [{"label": labels[i], "probability": round(probs[i], 4)} for i in top_idx]
        
        return {
            "label": predicted_label,
            "confidence": round(probs[predicted_idx], 4),
            "top3": top3,
        }
    except Exception as e:
        return {"error": str(e)}


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print(json.dumps({"error": "Image path required"}))
    else:
        image_path = sys.argv[1]
        result = predict(image_path)
        print(json.dumps(result))