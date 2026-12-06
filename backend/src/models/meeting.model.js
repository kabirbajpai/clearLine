import mongoose, { Schema } from "mongoose";

const meetingSchema = new Schema(
    {
        userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
        meetingCode: { type: String, required: true, trim: true },
        date: { type: Date, default: Date.now, required: true }
    },
    { timestamps: true }
);

const Meeting = mongoose.model("Meeting", meetingSchema);

export { Meeting };
