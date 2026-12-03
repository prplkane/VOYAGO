// frontend/src/pages/SupportPage.jsx
import React, { useState } from "react";
import {
  Container,
  Card,
  Button,
  Modal,
  Form,
  Alert,
  Accordion,
  Spinner,
} from "react-bootstrap";
import { useNavigate } from "react-router-dom";
import Layout from "../components/Layout";

export default function SupportPage() {
  const navigate = useNavigate();

  const [isSidebarOpen, setIsSidebarOpen] = useState(true);

  // page-level alert
  const [pageAlert, setPageAlert] = useState({ type: null, message: "" });

  // modal state and form
  const [showModal, setShowModal] = useState(false);
  const sending = false; // no network call yet, see handleSend

  const [form, setForm] = useState({
    name: "",
    email: "",
    subject: "",
    message: "",
  });
  const [, setFile] = useState(null);
  const [formError, setFormError] = useState("");

  // Basic validation
  function validateForm() {
    setFormError("");
    if (!form.name.trim()) return "Please enter your name.";
    const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!re.test(form.email)) return "Please enter a valid email.";
    if (!form.subject.trim()) return "Please enter a short subject.";
    if (!form.message.trim() || form.message.trim().length < 10)
      return "Please enter a message (at least 10 characters).";
    return null;
  }

  async function handleSend(e) {
    e?.preventDefault();
    const v = validateForm();
    if (v) {
      setFormError(v);
      return;
    }

    setFormError("");
    // There is no support backend in this project yet, so say so instead of pretending to send.
    setPageAlert({
      type: "info",
      message: "This demo does not send support messages yet. Your message was not sent.",
    });
    setShowModal(false);

  }

  return (
    <Layout
      isSidebarOpen={isSidebarOpen}
      onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)}
      pageTitle="Support"
    >
      <Container fluid style={{ padding: 24 }}>
        <Card style={{ 
          borderRadius: 16, 
          padding: 32, 
          maxWidth: 920, 
          margin: "0 auto",
          background: 'rgba(255, 255, 255, 0.95)',
          backdropFilter: 'blur(10px)',
          boxShadow: '0 8px 32px rgba(0, 0, 0, 0.08)',
          border: 'none',
        }}>

        {pageAlert.type && (
          <Alert
            variant={pageAlert.type}
            onClose={() => setPageAlert({ type: null, message: "" })}
            dismissible
            className="mt-3"
          >
            {pageAlert.message}
          </Alert>
        )}

        <Card style={{ 
          padding: 24, 
          borderRadius: 16, 
          background: 'linear-gradient(135deg, rgba(79, 70, 229, 0.05) 0%, rgba(59, 130, 246, 0.05) 50%, rgba(6, 182, 212, 0.05) 100%)',
          marginTop: 24,
          border: '1px solid #e2e8f0',
          boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
        }}>
          <h4 style={{ marginBottom: 8, fontWeight: 700, color: 'var(--bs-gray-900)' }}>Contact Options</h4>
          <p className="text-muted" style={{ marginBottom: 16 }}>
            Choose how you would like to reach us:
          </p>

          <div className="d-flex flex-column" style={{ gap: 12, marginTop: 6 }}>
            <Button
              onClick={() => setShowModal(true)}
              aria-controls="contact-modal"
              aria-expanded={showModal}
              style={{
                background: 'linear-gradient(135deg, var(--bs-primary) 0%, var(--bs-indigo) 100%)',
                color: 'white',
                border: 'none',
                borderRadius: 12,
                padding: '12px 24px',
                fontWeight: 600,
              }}
            >
              Email Support
            </Button>

            <Button
              onClick={() => navigate("/dashboard")}
              style={{
                background: 'linear-gradient(135deg, var(--bs-gray) 0%, var(--bs-gray-dark) 100%)',
                color: 'white',
                border: 'none',
                borderRadius: 12,
                padding: '12px 24px',
                fontWeight: 600,
              }}
            >
              Back to Dashboard
            </Button>
          </div>
        </Card>

        <Card style={{ 
          marginTop: 24, 
          padding: 24,
          borderRadius: 16,
          border: '1px solid #e2e8f0',
          boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
        }}>
          <h5 style={{ marginBottom: 16, fontWeight: 700, color: 'var(--bs-gray-900)' }}>Quick help — FAQs</h5>
          <Accordion defaultActiveKey="0">
            <Accordion.Item eventKey="0">
              <Accordion.Header>How long until I get a response?</Accordion.Header>
              <Accordion.Body>
                Our support team typically responds within 24–48 hours. For urgent booking issues, please include "URGENT" in the subject.
              </Accordion.Body>
            </Accordion.Item>

            <Accordion.Item eventKey="1">
              <Accordion.Header>Can I cancel or change a booking?</Accordion.Header>
              <Accordion.Body>
                You can view and manage bookings from your Dashboard → Bookings. If you need help, send us a message and include your booking ID.
              </Accordion.Body>
            </Accordion.Item>

            <Accordion.Item eventKey="2">
              <Accordion.Header>How do refunds work?</Accordion.Header>
              <Accordion.Body>
                Refunds depend on the provider's policy. Contact support with your booking details and we will help start the process.
              </Accordion.Body>
            </Accordion.Item>
          </Accordion>
        </Card>

        <div style={{ marginTop: 24, textAlign: "center", color: "#64748b" }}>
          <p style={{ fontWeight: 500 }}>More help resources coming soon!</p>
        </div>
      </Card>
      </Container>

      {/* Contact Modal */}
      <Modal
        id="contact-modal"
        show={showModal}
        onHide={() => {
          if (!sending) {
            setShowModal(false);
            setFormError("");
          }
        }}
        centered
      >
        <Modal.Header closeButton>
          <Modal.Title>Contact Support</Modal.Title>
        </Modal.Header>

        <Form onSubmit={handleSend}>
          <Modal.Body>
            {formError && <Alert variant="danger">{formError}</Alert>}

            <Form.Group className="mb-3" controlId="supportName">
              <Form.Label style={{ fontWeight: 600, color: 'var(--bs-gray-900)' }}>Name</Form.Label>
              <Form.Control
                type="text"
                placeholder="Full name"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                required
                disabled={sending}
                style={{ borderRadius: 12, border: '2px solid #e2e8f0', padding: '12px 16px' }}
              />
            </Form.Group>

            <Form.Group className="mb-3" controlId="supportEmail">
              <Form.Label style={{ fontWeight: 600, color: 'var(--bs-gray-900)' }}>Email</Form.Label>
              <Form.Control
                type="email"
                placeholder="you@example.com"
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                required
                disabled={sending}
                style={{ borderRadius: 12, border: '2px solid #e2e8f0', padding: '12px 16px' }}
              />
            </Form.Group>

            <Form.Group className="mb-3" controlId="supportSubject">
              <Form.Label style={{ fontWeight: 600, color: 'var(--bs-gray-900)' }}>Subject</Form.Label>
              <Form.Control
                type="text"
                placeholder="Short summary"
                value={form.subject}
                onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))}
                required
                disabled={sending}
                style={{ borderRadius: 12, border: '2px solid #e2e8f0', padding: '12px 16px' }}
              />
            </Form.Group>

            <Form.Group className="mb-3" controlId="supportMessage">
              <Form.Label style={{ fontWeight: 600, color: 'var(--bs-gray-900)' }}>Message</Form.Label>
              <Form.Control
                as="textarea"
                rows={5}
                placeholder="Describe the issue or question..."
                value={form.message}
                onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
                required
                disabled={sending}
                style={{ borderRadius: 12, border: '2px solid #e2e8f0', padding: '12px 16px' }}
              />
            </Form.Group>

            <Form.Group controlId="supportFile" className="mb-2">
              <Form.Label className="d-block">Optional: Attach a file</Form.Label>
              <Form.Control
                type="file"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                disabled={sending}
              />
              <Form.Text className="text-muted">
                Screenshots or receipts help us troubleshoot faster. Max 5MB.
              </Form.Text>
            </Form.Group>
          </Modal.Body>

          <Modal.Footer>
            <Button
              onClick={() => setShowModal(false)}
              disabled={sending}
              style={{
                background: 'var(--bs-gray)',
                color: 'white',
                border: 'none',
                borderRadius: 12,
                padding: '10px 24px',
                fontWeight: 600,
              }}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={sending}
              style={{
                background: 'linear-gradient(135deg, var(--bs-primary) 0%, var(--bs-indigo) 100%)',
                color: 'white',
                border: 'none',
                borderRadius: 12,
                padding: '10px 24px',
                fontWeight: 600,
              }}
            >
              {sending ? (
                <>
                  <Spinner as="span" animation="border" size="sm" role="status" aria-hidden="true" />{" "}
                  Sending...
                </>
              ) : (
                "Send message"
              )}
            </Button>
          </Modal.Footer>
        </Form>
      </Modal>
    </Layout>
  );
}
