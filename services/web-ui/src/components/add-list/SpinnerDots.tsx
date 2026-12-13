export default function SpinnerDots({ color }: { color: string }) {
  return (
    <span style={{ display: 'inline-flex', gap: '6px', alignItems: 'center' }}>
      {[0, 1, 2].map(i => (
        <span
          key={i}
          style={{
            width: 10, height: 10, borderRadius: '50%',
            backgroundColor: color,
            animation: `scanDot 1.2s ease-in-out ${i * 0.2}s infinite`,
            opacity: 0.7,
          }}
        />
      ))}
    </span>
  );
}
