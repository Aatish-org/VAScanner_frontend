import { useState } from "react";

function TechStackInput({ onResults, onScanStart }) {

    const [stack, setStack] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");


    const sanitizeStackInput = (raw) => raw
        .split(",")
        .map(item => item.trim())
        .filter(Boolean);


    const handleCheck = async () => {

        const normalizedStack = sanitizeStackInput(stack);

        if (normalizedStack.length === 0) {
            setError("Please enter at least one technology.");
            return;
        }

        setError("");
        setLoading(true);
        onScanStart?.(normalizedStack);

        try {

            const response = await fetch(
                "http://localhost:3001/scan",
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({ stack: normalizedStack })
                }
            );

            if (!response.ok) {
                throw new Error("Server Error");
            }

            const data = await response.json();
            const safeResults = Array.isArray(data?.results) ? data.results : [];

            onResults({
                threatsFound: typeof data?.threatsFound === "number" ? data.threatsFound : safeResults.length,
                results: safeResults
            });

        } catch (err) {

            console.error(err);

            if (err.message.includes("Server")) {
                setError("Server error. Try again later.");
            } else {
                setError("Backend not responding.");
            }

            onResults?.({ threatsFound: 0, results: [] });

        }

        setLoading(false);
    };


    return (
        <div className="techstack-box">

            <div className="search-container">

                <input
                    type="text"
                    placeholder="Enter tech stack (React, Node, MySQL, Django...)"
                    value={stack}
                    onChange={(e) => setStack(e.target.value)}
                    className="tech-input"
                    onKeyPress={(e) =>
                        e.key === "Enter" && !loading && handleCheck()
                    }
                />


                <button
                    onClick={handleCheck}
                    disabled={loading}
                    className={`check-btn ${loading ? "loading" : ""}`}
                >
                    {loading ? (
                        <>
                            <span className="spinner"></span>
                            Scanning...
                        </>
                    ) : (
                        "Scan Now"
                    )}
                </button>

            </div>


            {error && <p className="error-text">{error}</p>}

        </div>
    );
}

export default TechStackInput;
