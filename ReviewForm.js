import React, { useState } from "react";

function ReviewForm() {
  const [dishId, setDishId] = useState("");
  const [rating, setRating] = useState("");
  const [text, setText] = useState("");
  const [coupon, setCoupon] = useState(null);

  const submitReview = async () => {
    const res = await fetch("http://localhost:5000/review", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        dish_id: dishId,
        rating: rating,
        review_text: text,
        user_name: "Guest"
      })
    });

    const data = await res.json();
    setCoupon(data.coupon);
  };

  return (
    <div style={{ marginTop: 20 }}>
      <h2>Submit Review</h2>

      <input placeholder="Dish ID" onChange={(e) => setDishId(e.target.value)} />
      <br />
      <input placeholder="Rating (1-5)" onChange={(e) => setRating(e.target.value)} />
      <br />
      <textarea placeholder="Write your review..." onChange={(e) => setText(e.target.value)} />
      <br />
      <button onClick={submitReview}>Submit</button>

      {coupon && (
        <div style={{ backgroundColor: "lightgreen", padding: 20, marginTop: 20 }}>
          <h3>🎉 Coupon Unlocked!</h3>
          <p>Code: {coupon.code}</p>
          <p>Discount: {coupon.discount}%</p>
        </div>
      )}
    </div>
  );
}

export default ReviewForm;
